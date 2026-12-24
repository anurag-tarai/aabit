package com.aabit.backend.backup;

import com.aabit.backend.backup.repository.BackupConfigRepository;
import com.aabit.backend.backup.service.GitHubBackupService;
import com.aabit.backend.roadmap.repository.RoadmapActivityLogRepository;
import com.aabit.backend.roadmap.repository.RoadmapProjectRepository;
import com.aabit.backend.roadmap.repository.RoadmapStepRepository;
import com.aabit.backend.tasks.entity.TaskCategory;
import com.aabit.backend.tasks.entity.TaskItem;
import com.aabit.backend.tasks.entity.TaskSubtask;
import com.aabit.backend.tasks.repository.TaskCategoryRepository;
import com.aabit.backend.tasks.repository.TaskGateStateRepository;
import com.aabit.backend.tasks.repository.TaskItemRepository;
import com.aabit.backend.tasks.repository.TaskSubtaskRepository;
import com.aabit.backend.timeline.entity.TimelineEvent;
import com.aabit.backend.timeline.entity.TimelineHighlight;
import com.aabit.backend.timeline.repository.TimelineEventRepository;
import com.aabit.backend.timeline.repository.TimelineHighlightRepository;
import com.aabit.backend.tracker.repository.ArcRuleRepository;
import com.aabit.backend.tracker.repository.TrackerDailyLogRepository;
import com.aabit.backend.tracker.repository.TrackerHabitRepository;
import com.aabit.backend.tracker.repository.TrackerTemplateRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.Spy;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class GitHubBackupServiceTest {

    @Mock BackupConfigRepository configRepo;
    @Mock TrackerTemplateRepository templateRepo;
    @Mock TrackerHabitRepository habitRepo;
    @Mock TrackerDailyLogRepository logRepo;
    @Mock ArcRuleRepository ruleRepo;
    @Mock RoadmapProjectRepository projectRepo;
    @Mock RoadmapStepRepository stepRepo;
    @Mock RoadmapActivityLogRepository activityRepo;
    @Mock TaskCategoryRepository taskCategoryRepo;
    @Mock TaskItemRepository taskItemRepo;
    @Mock TaskSubtaskRepository taskSubtaskRepo;
    @Mock TaskGateStateRepository taskGateRepo;
    @Mock TimelineEventRepository timelineEventRepo;
    @Mock TimelineHighlightRepository timelineHighlightRepo;
    @Spy ObjectMapper objectMapper = new ObjectMapper().registerModule(new JavaTimeModule());

    @InjectMocks GitHubBackupService service;

    @Test
    void buildsOneDateWiseFilenamePerUtcDay() {
        OffsetDateTime morning = OffsetDateTime.of(2026, 12, 23, 6, 15, 0, 0, ZoneOffset.UTC);
        OffsetDateTime night = OffsetDateTime.of(2026, 12, 23, 23, 59, 59, 0, ZoneOffset.UTC);
        OffsetDateTime nextDay = OffsetDateTime.of(2026, 12, 24, 0, 0, 1, 0, ZoneOffset.UTC);

        assertEquals("backup_2026-12-23.json", service.dailyBackupFilename(morning));
        assertEquals("backup_2026-12-23.json", service.dailyBackupFilename(night));
        assertEquals("backup_2026-12-24.json", service.dailyBackupFilename(nextDay));
    }

    @Test
    void exportSnapshotIncludesTasksModule() throws Exception {
        UUID userId = UUID.randomUUID();
        UUID taskId = UUID.randomUUID();

        TaskCategory category = new TaskCategory();
        category.setId(UUID.randomUUID());
        category.setUserId(userId);
        category.setName("Backend");

        TaskItem task = new TaskItem();
        task.setId(taskId);
        task.setUserId(userId);
        task.setTitle("Ship date-wise backup");

        TaskSubtask subtask = new TaskSubtask();
        subtask.setId(UUID.randomUUID());
        subtask.setTaskId(taskId);
        subtask.setTitle("Update SHA on overwrite");

        TimelineEvent event = TimelineEvent.builder()
                .id(UUID.randomUUID())
                .userId(userId)
                .eventDate(LocalDate.of(2026, 12, 25))
                .title("Christmas")
                .isHoliday(true)
                .build();

        TimelineHighlight highlight = TimelineHighlight.builder()
                .id(UUID.randomUUID())
                .userId(userId)
                .highlightDate(LocalDate.of(2026, 12, 24))
                .text("Shipped Time Line module")
                .tag("day-highlight")
                .build();

        when(templateRepo.findByUserIdOrderByCreatedAtDesc(userId)).thenReturn(List.of());
        when(logRepo.findByUserId(userId)).thenReturn(List.of());
        when(ruleRepo.findByUserIdOrderByRuleGroupAscSortOrderAsc(userId)).thenReturn(List.of());
        when(projectRepo.findByUserIdOrderByCreatedAtDesc(userId)).thenReturn(List.of());
        when(activityRepo.findByUserIdOrderByStartedAtDesc(userId)).thenReturn(List.of());
        when(taskCategoryRepo.findByUserIdOrderByCreatedAtAsc(userId)).thenReturn(List.of(category));
        when(taskItemRepo.findByUserIdOrderByDeadlineAsc(userId)).thenReturn(List.of(task));
        when(taskSubtaskRepo.findByTaskIdInOrderBySortOrderAscCreatedAtAsc(List.of(taskId))).thenReturn(List.of(subtask));
        when(taskGateRepo.findById(userId)).thenReturn(Optional.empty());
        when(timelineEventRepo.findByUserIdOrderByEventDateAscCreatedAtAsc(userId)).thenReturn(List.of(event));
        when(timelineHighlightRepo.findByUserIdOrderByHighlightDateAsc(userId)).thenReturn(List.of(highlight));

        String json = service.exportSnapshotJson(userId);
        JsonNode root = objectMapper.readTree(json);

        assertEquals("aabit-v3", root.get("schema").asText());
        assertEquals(1, root.get("taskCategories").size());
        assertEquals("Backend", root.get("taskCategories").get(0).get("name").asText());
        assertEquals(1, root.get("taskItems").size());
        assertEquals("Ship date-wise backup", root.get("taskItems").get(0).get("title").asText());
        assertEquals(1, root.get("taskSubtasks").size());
        assertEquals("Update SHA on overwrite", root.get("taskSubtasks").get(0).get("title").asText());
        assertTrue(root.has("taskGateState"));
        assertEquals(1, root.get("timelineEvents").size());
        assertEquals("Christmas", root.get("timelineEvents").get(0).get("title").asText());
        assertTrue(root.get("timelineEvents").get(0).get("isHoliday").asBoolean());
        assertEquals(1, root.get("timelineHighlights").size());
        assertEquals("Shipped Time Line module", root.get("timelineHighlights").get(0).get("text").asText());
        assertEquals("day-highlight", root.get("timelineHighlights").get(0).get("tag").asText());
    }
}
