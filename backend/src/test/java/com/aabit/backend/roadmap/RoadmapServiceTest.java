package com.aabit.backend.roadmap;

import com.aabit.backend.backup.BackupDirtyTracker;
import com.aabit.backend.roadmap.dto.RoadmapDtos.ImportProjectRequest;
import com.aabit.backend.roadmap.dto.RoadmapDtos.ProjectResponse;
import com.aabit.backend.roadmap.dto.RoadmapDtos.StepInput;
import com.aabit.backend.roadmap.entity.RoadmapActivityLog;
import com.aabit.backend.roadmap.entity.RoadmapProject;
import com.aabit.backend.roadmap.entity.RoadmapStep;
import com.aabit.backend.roadmap.repository.RoadmapActivityLogRepository;
import com.aabit.backend.roadmap.repository.RoadmapProjectRepository;
import com.aabit.backend.roadmap.repository.RoadmapStepRepository;
import com.aabit.backend.roadmap.service.RoadmapService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class RoadmapServiceTest {

    @Mock RoadmapProjectRepository projectRepo;
    @Mock RoadmapStepRepository stepRepo;
    @Mock RoadmapActivityLogRepository activityRepo;
    @Mock BackupDirtyTracker dirtyTracker;

    @InjectMocks RoadmapService service;

    @Test
    void activateAllowsMultipleActiveRoadmapsSimultaneously() {
        UUID userId = UUID.randomUUID();
        UUID targetId = UUID.randomUUID();

        RoadmapProject target = RoadmapProject.builder().id(targetId).userId(userId).title("Flute").status("DRAFT").build();

        when(projectRepo.findByIdAndUserId(targetId, userId)).thenReturn(Optional.of(target));
        when(projectRepo.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(stepRepo.findByProjectIdOrderBySortOrderAsc(targetId)).thenReturn(List.of());
        when(activityRepo.findByProjectIdInOrderByStartedAtDesc(List.of(targetId))).thenReturn(List.of());

        ProjectResponse res = service.activateProject(userId, targetId);
        assertEquals("ACTIVE", res.status());
        assertNull(res.completedAt());
    }

    @Test
    void toggleStepCompletesProjectWhenAllStepsDone() {
        UUID userId = UUID.randomUUID();
        UUID projId = UUID.randomUUID();
        UUID stepId = UUID.randomUUID();

        RoadmapProject proj = RoadmapProject.builder().id(projId).userId(userId).title("Sketch").status("ACTIVE").build();
        RoadmapStep step = RoadmapStep.builder()
                .id(stepId).projectId(projId).sprintNum(1).sprintLabel("S1").dayRange("D1").title("Spine")
                .completed(false).sortOrder(0).build();

        when(stepRepo.findById(stepId)).thenReturn(Optional.of(step));
        when(projectRepo.findByIdAndUserId(projId, userId)).thenReturn(Optional.of(proj));
        when(stepRepo.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(stepRepo.findByProjectIdOrderBySortOrderAsc(projId)).thenReturn(List.of(step));
        when(projectRepo.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(activityRepo.findByProjectIdInOrderByStartedAtDesc(any())).thenReturn(List.of());

        ProjectResponse res = service.toggleStep(userId, stepId);
        assertEquals("COMPLETED", res.status());
        assertTrue(res.steps().get(0).done());
    }

    @Test
    void importProjectNormalizesPracticeModeAndTargetMinutes() {
        UUID userId = UUID.randomUUID();
        UUID projId = UUID.randomUUID();

        when(projectRepo.save(any(RoadmapProject.class))).thenAnswer(inv -> {
            RoadmapProject p = inv.getArgument(0);
            p.setId(projId);
            return p;
        });
        when(stepRepo.saveAll(any())).thenAnswer(inv -> {
            List<RoadmapStep> saved = inv.getArgument(0);
            for (RoadmapStep s : saved) {
                s.setId(UUID.randomUUID());
            }
            return saved;
        });

        ImportProjectRequest req = new ImportProjectRequest(
                "50 Drawing Exercises",
                List.of(
                        new StepInput(1, "LVL 1", "Ex 1", "Controlled Lines", "https://youtu.be/1aJOCrG8JEU?t=35", "Trace 8x", 45),
                        new StepInput(1, "LVL 1", "Ex 2", "Point Coordination", "https://youtu.be/1aJOCrG8JEU?t=54", "Radial lines", 2)
                ),
                "practice_deck"
        );

        ProjectResponse res = service.importProject(userId, req);
        assertEquals("PRACTICE", res.mode());
        assertEquals(45, res.steps().get(0).targetMinutes());
        assertEquals(30, res.steps().get(1).targetMinutes());
        assertEquals("NEW", res.steps().get(0).balanceStatus());
        assertEquals(0, res.exploredSteps());
    }

    @Test
    void listProjectsComputesPerStepPracticeBalanceStatsWithoutExtraQueries() {
        UUID userId = UUID.randomUUID();
        UUID projId = UUID.randomUUID();
        UUID sNew = UUID.randomUUID();
        UUID sActive = UUID.randomUUID();
        UUID sBalanced = UUID.randomUUID();
        UUID sOver = UUID.randomUUID();

        RoadmapProject proj = RoadmapProject.builder()
                .id(projId).userId(userId).title("50 Drawing Exercises").status("ACTIVE").mode("PRACTICE").build();

        List<RoadmapStep> steps = List.of(
                RoadmapStep.builder().id(sNew).projectId(projId).sprintNum(1).sprintLabel("LVL 1").dayRange("Ex 1").title("New").completed(false).sortOrder(0).targetMinutes(30).build(),
                RoadmapStep.builder().id(sActive).projectId(projId).sprintNum(1).sprintLabel("LVL 1").dayRange("Ex 2").title("Active").completed(false).sortOrder(1).targetMinutes(30).build(),
                RoadmapStep.builder().id(sBalanced).projectId(projId).sprintNum(1).sprintLabel("LVL 1").dayRange("Ex 3").title("Balanced").completed(false).sortOrder(2).targetMinutes(30).build(),
                RoadmapStep.builder().id(sOver).projectId(projId).sprintNum(1).sprintLabel("LVL 1").dayRange("Ex 4").title("Over").completed(false).sortOrder(3).targetMinutes(30).build()
        );

        OffsetDateTime older = OffsetDateTime.now().minusDays(3);
        OffsetDateTime newer = OffsetDateTime.now().minusHours(2);

        List<RoadmapActivityLog> logs = List.of(
                RoadmapActivityLog.builder().id(UUID.randomUUID()).projectId(projId).stepId(sActive).userId(userId).startedAt(older).endedAt(older.plusMinutes(15)).durationMinutes(15).note("warmup").build(),
                RoadmapActivityLog.builder().id(UUID.randomUUID()).projectId(projId).stepId(sBalanced).userId(userId).startedAt(older).endedAt(older.plusMinutes(30)).durationMinutes(30).note("solid").build(),
                RoadmapActivityLog.builder().id(UUID.randomUUID()).projectId(projId).stepId(sOver).userId(userId).startedAt(older).endedAt(older.plusMinutes(25)).durationMinutes(25).note("grind 1").build(),
                RoadmapActivityLog.builder().id(UUID.randomUUID()).projectId(projId).stepId(sOver).userId(userId).startedAt(newer).endedAt(newer.plusMinutes(20)).durationMinutes(20).note("grind 2").build()
        );

        when(projectRepo.findByUserIdOrderByCreatedAtDesc(userId)).thenReturn(List.of(proj));
        when(stepRepo.findByProjectIdInOrderBySortOrderAsc(List.of(projId))).thenReturn(steps);
        when(activityRepo.findByProjectIdInOrderByStartedAtDesc(List.of(projId))).thenReturn(logs);

        List<ProjectResponse> res = service.listProjects(userId);
        assertEquals(1, res.size());
        ProjectResponse p = res.get(0);
        assertEquals("PRACTICE", p.mode());
        assertEquals(90, p.totalMinutes());
        assertEquals(3, p.exploredSteps());
        assertEquals(1, p.balancedSteps());
        assertEquals(1, p.overSpentSteps());

        assertEquals("NEW", p.steps().get(0).balanceStatus());
        assertEquals(0, p.steps().get(0).practicedMinutes());
        assertNull(p.steps().get(0).lastPracticedAt());

        assertEquals("ACTIVE", p.steps().get(1).balanceStatus());
        assertEquals(15, p.steps().get(1).practicedMinutes());
        assertEquals(1, p.steps().get(1).sessionCount());

        assertEquals("BALANCED", p.steps().get(2).balanceStatus());
        assertEquals(30, p.steps().get(2).practicedMinutes());

        assertEquals("OVER_SPENT", p.steps().get(3).balanceStatus());
        assertEquals(45, p.steps().get(3).practicedMinutes());
        assertEquals(2, p.steps().get(3).sessionCount());
        assertEquals(newer, p.steps().get(3).lastPracticedAt());

        verify(activityRepo, times(1)).findByProjectIdInOrderByStartedAtDesc(List.of(projId));
    }
}
