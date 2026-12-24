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
}
