package com.aabit.backend.roadmap;

import com.aabit.backend.backup.BackupDirtyTracker;
import com.aabit.backend.roadmap.dto.RoadmapDtos.ProjectResponse;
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

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class RoadmapServiceTest {

    @Mock RoadmapProjectRepository projectRepo;
    @Mock RoadmapStepRepository stepRepo;
    @Mock RoadmapActivityLogRepository activityRepo;
    @Mock BackupDirtyTracker dirtyTracker;

    @InjectMocks RoadmapService service;

    @Test
    void activateThrows409WhenAnotherActiveProjectHasRemainingSteps() {
        UUID userId = UUID.randomUUID();
        UUID activeId = UUID.randomUUID();
        UUID targetId = UUID.randomUUID();

        RoadmapProject active = RoadmapProject.builder().id(activeId).userId(userId).title("Sketch").status("ACTIVE").build();
        RoadmapProject target = RoadmapProject.builder().id(targetId).userId(userId).title("Flute").status("DRAFT").build();

        when(projectRepo.findByIdAndUserId(targetId, userId)).thenReturn(Optional.of(target));
        when(projectRepo.findFirstByUserIdAndStatus(userId, "ACTIVE")).thenReturn(Optional.of(active));
        when(stepRepo.findByProjectIdOrderBySortOrderAsc(activeId)).thenReturn(List.of(
                RoadmapStep.builder().id(UUID.randomUUID()).projectId(activeId).completed(false).sortOrder(0).build()
        ));

        IllegalStateException ex = assertThrows(IllegalStateException.class,
                () -> service.activateProject(userId, targetId));
        assertTrue(ex.getMessage().contains("FOCUS LOCK"));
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
}
