package com.aabit.backend.timeline;

import com.aabit.backend.auth.entity.User;
import com.aabit.backend.auth.repository.UserRepository;
import com.aabit.backend.backup.BackupDirtyTracker;
import com.aabit.backend.experience.entity.ExperienceEntry;
import com.aabit.backend.experience.entity.Tag;
import com.aabit.backend.experience.repository.ExperienceRepository;
import com.aabit.backend.experience.repository.TagRepository;
import com.aabit.backend.roadmap.entity.RoadmapActivityLog;
import com.aabit.backend.roadmap.repository.RoadmapActivityLogRepository;
import com.aabit.backend.tasks.entity.TaskCategory;
import com.aabit.backend.tasks.entity.TaskItem;
import com.aabit.backend.tasks.entity.TaskItem.Priority;
import com.aabit.backend.tasks.entity.TaskItem.Status;
import com.aabit.backend.tasks.repository.TaskCategoryRepository;
import com.aabit.backend.tasks.repository.TaskItemRepository;
import com.aabit.backend.timeline.dto.TimelineDtos.*;
import com.aabit.backend.timeline.entity.TimelineEvent;
import com.aabit.backend.timeline.entity.TimelineHighlight;
import com.aabit.backend.timeline.repository.TimelineEventRepository;
import com.aabit.backend.timeline.repository.TimelineHighlightRepository;
import com.aabit.backend.timeline.service.TimelineService;
import com.aabit.backend.tracker.entity.TrackerDailyLog;
import com.aabit.backend.tracker.entity.TrackerHabit;
import com.aabit.backend.tracker.entity.TrackerTemplate;
import com.aabit.backend.tracker.repository.TrackerDailyLogRepository;
import com.aabit.backend.tracker.repository.TrackerHabitRepository;
import com.aabit.backend.tracker.repository.TrackerTemplateRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.*;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class TimelineServiceTest {

    @Mock TrackerTemplateRepository templateRepo;
    @Mock TrackerHabitRepository habitRepo;
    @Mock TrackerDailyLogRepository dailyLogRepo;
    @Mock TaskItemRepository taskItemRepo;
    @Mock TaskCategoryRepository taskCategoryRepo;
    @Mock RoadmapActivityLogRepository roadmapActivityRepo;
    @Mock ExperienceRepository experienceRepo;
    @Mock TagRepository tagRepo;
    @Mock UserRepository userRepo;
    @Mock TimelineEventRepository eventRepo;
    @Mock TimelineHighlightRepository highlightRepo;
    @Mock BackupDirtyTracker dirtyTracker;

    TimelineService service;

    @BeforeEach
    void setUp() {
        service = new TimelineService(
                templateRepo, habitRepo, dailyLogRepo,
                taskItemRepo, taskCategoryRepo, roadmapActivityRepo,
                experienceRepo, tagRepo, userRepo,
                eventRepo, highlightRepo, dirtyTracker
        );
    }

    @Test
    void defBreakdownHandlesZeroAndFullAndCappedValues() {
        // Zero habits and zero tasks, 0 roadmap, no journal/highlight
        DefBreakdownDto empty = TimelineService.computeDefBreakdown(0, 0, 0, 0, 0, false, 0);
        assertEquals(0, empty.habitsPts());
        assertEquals(0, empty.tasksPts());
        assertEquals(0, empty.roadmapPts());
        assertEquals(0, empty.journalPts());

        // Partial completion: 1/3 habits -> 13, 1/2 tasks -> 15, 20m roadmap -> 10, highlight only -> 15
        DefBreakdownDto partial = TimelineService.computeDefBreakdown(1, 3, 1, 2, 20, true, 0);
        assertEquals(13, partial.habitsPts());
        assertEquals(15, partial.tasksPts());
        assertEquals(10, partial.roadmapPts());
        assertEquals(15, partial.journalPts());

        // Full + over-cap roadmap (120m still caps at 15)
        DefBreakdownDto capped = TimelineService.computeDefBreakdown(5, 5, 4, 4, 120, false, 2);
        assertEquals(40, capped.habitsPts());
        assertEquals(30, capped.tasksPts());
        assertEquals(15, capped.roadmapPts());
        assertEquals(15, capped.journalPts());
    }

    @Test
    void getTimelineFallsBackToDefaultTimezoneAndClampsSpanAndBucketsZeroNPlusOne() {
        UUID userId = UUID.randomUUID();
        ZoneId ist = ZoneId.of("Asia/Kolkata");
        LocalDate from = LocalDate.of(2026, 12, 1);
        LocalDate requestedTo = LocalDate.of(2027, 6, 1); // > 90 days -> should clamp to +89 days (90 days inclusive)
        LocalDate clampedTo = from.plusDays(89);

        UUID templateId = UUID.randomUUID();
        UUID h1Id = UUID.randomUUID();
        UUID h2Id = UUID.randomUUID();
        UUID eventTaskId = UUID.randomUUID();

        TrackerTemplate tpl = TrackerTemplate.builder().id(templateId).userId(userId).isActive(true).build();
        TrackerHabit h1 = TrackerHabit.builder().id(h1Id).templateId(templateId).name("Read").category("MIND").noExcuse(true).build();
        TrackerHabit h2 = TrackerHabit.builder().id(h2Id).templateId(templateId).name("Run").category("BODY").noExcuse(false).build();
        TrackerDailyLog l1 = TrackerDailyLog.builder().userId(userId).habitId(h1Id).logDate(from).completed(true).build();

        TaskItem eventTask = TaskItem.builder()
                .id(eventTaskId).userId(userId).title("Demo Day")
                .priority(Priority.MEDIUM).status(Status.DONE)
                .deadline(from.atTime(23, 59).atZone(ist).toOffsetDateTime())
                .build();

        RoadmapActivityLog roadmapLog = RoadmapActivityLog.builder()
                .id(UUID.randomUUID()).userId(userId)
                .startedAt(from.atTime(9, 0).atZone(ist).toOffsetDateTime())
                .durationMinutes(30)
                .build();

        ExperienceEntry entry = new ExperienceEntry();
        entry.setId(UUID.randomUUID());
        entry.setTimestamp(from.atTime(10, 0).atZone(ist).toInstant());

        TimelineHighlight hl = TimelineHighlight.builder()
                .id(UUID.randomUUID()).userId(userId).highlightDate(from)
                .text("Great focus").tag("day-highlight").build();

        TimelineEvent ev = TimelineEvent.builder()
                .id(UUID.randomUUID()).userId(userId).eventDate(from)
                .title("Demo Day").isHoliday(false).linkedTaskId(eventTaskId).build();

        TimelineEvent holiday = TimelineEvent.builder()
                .id(UUID.randomUUID()).userId(userId).eventDate(from.plusDays(1))
                .title("Rest Day").isHoliday(true).linkedTaskId(null).build();

        when(templateRepo.findFirstByUserIdAndIsActiveTrueOrderByCreatedAtDesc(userId)).thenReturn(Optional.of(tpl));
        when(habitRepo.findByTemplateIdOrderBySortOrderAsc(templateId)).thenReturn(List.of(h1, h2));
        when(dailyLogRepo.findByUserIdAndHabitIdInAndLogDateBetween(userId, List.of(h1Id, h2Id), from, clampedTo))
                .thenReturn(List.of(l1));
        when(taskItemRepo.findByUserIdOrderByDeadlineAsc(userId)).thenReturn(List.of(eventTask));
        when(roadmapActivityRepo.findByUserIdOrderByStartedAtDesc(userId)).thenReturn(List.of(roadmapLog));
        when(experienceRepo.findActiveByUserIdAndTimestampBetween(eq(userId), any(), any())).thenReturn(List.of(entry));
        when(highlightRepo.findByUserIdAndHighlightDateBetweenOrderByHighlightDateAsc(userId, from, clampedTo))
                .thenReturn(List.of(hl));
        when(eventRepo.findByUserIdAndEventDateBetweenOrderByEventDateAscCreatedAtAsc(userId, from, clampedTo))
                .thenReturn(List.of(ev, holiday));

        TimelineRangeResponse resp = service.getTimeline(userId, from, requestedTo, "Invalid/Zone_Name");

        assertEquals("Asia/Kolkata", resp.timezone());
        assertEquals(from, resp.from());
        assertEquals(clampedTo, resp.to());
        assertEquals(90, resp.days().size());

        TimelineDayDto day0 = resp.days().get(0);
        // 1/2 habits (20) + 1/1 tasks (30) + 30m roadmap (15) + highlight+journal (15) = 80
        assertEquals(80, day0.defScore());
        assertEquals(20, day0.defBreakdown().habitsPts());
        assertEquals(30, day0.defBreakdown().tasksPts());
        assertEquals(15, day0.defBreakdown().roadmapPts());
        assertEquals(15, day0.defBreakdown().journalPts());
        assertEquals(30, day0.roadmapMinutes());
        assertEquals(1, day0.journalCount());
        assertNotNull(day0.highlight());
        assertEquals("Great focus", day0.highlight().text());
        assertEquals("day-highlight", day0.highlight().tag());
        assertTrue(day0.tasks().get(0).fromEvent());
        assertTrue(day0.tasks().get(0).done());
        assertFalse(day0.isHoliday());

        TimelineDayDto day1 = resp.days().get(1);
        assertTrue(day1.isHoliday());
        assertEquals(0, day1.defScore());

        // Single batch call per repository
        verify(dailyLogRepo, times(1)).findByUserIdAndHabitIdInAndLogDateBetween(any(), any(), any(), any());
        verify(taskItemRepo, times(1)).findByUserIdOrderByDeadlineAsc(userId);
        verify(roadmapActivityRepo, times(1)).findByUserIdOrderByStartedAtDesc(userId);
        verify(experienceRepo, times(1)).findActiveByUserIdAndTimestampBetween(eq(userId), any(), any());
    }

    @Test
    void blankHighlightDeletesHighlightAndSoftDeletesLinkedExperienceEntry() {
        UUID userId = UUID.randomUUID();
        LocalDate date = LocalDate.of(2026, 12, 20);
        UUID entryId = UUID.randomUUID();

        User owner = new User();
        owner.setId(userId);

        ExperienceEntry linkedEntry = new ExperienceEntry();
        linkedEntry.setId(entryId);
        linkedEntry.setUser(owner);
        linkedEntry.setDeleted(false);

        TimelineHighlight existing = TimelineHighlight.builder()
                .id(UUID.randomUUID())
                .userId(userId)
                .highlightDate(date)
                .text("Old highlight")
                .tag("day-highlight")
                .experienceEntryId(entryId)
                .build();

        when(highlightRepo.findByUserIdAndHighlightDate(userId, date)).thenReturn(Optional.of(existing));
        when(experienceRepo.findById(entryId)).thenReturn(Optional.of(linkedEntry));

        HighlightResponse resp = service.upsertHighlight(userId, date, new UpsertHighlightRequest("   ", "Asia/Kolkata"));

        assertNull(resp.highlight());
        assertTrue(linkedEntry.isDeleted());
        verify(experienceRepo).save(linkedEntry);
        verify(highlightRepo).delete(existing);
        verify(dirtyTracker).markDirty(userId);
    }

    @Test
    void upsertHighlightCreatesReadableDayHighlightExperienceEntry() {
        UUID userId = UUID.randomUUID();
        LocalDate date = LocalDate.of(2026, 12, 24);
        User user = new User();
        user.setId(userId);

        Tag tag = new Tag();
        tag.setId(UUID.randomUUID());
        tag.setName("day-highlight");
        tag.setUser(user);

        UUID savedEntryId = UUID.randomUUID();
        UUID savedHighlightId = UUID.randomUUID();

        when(highlightRepo.findByUserIdAndHighlightDate(userId, date)).thenReturn(Optional.empty());
        when(userRepo.findById(userId)).thenReturn(Optional.of(user));
        when(tagRepo.findByNameAndUserId("day-highlight", userId)).thenReturn(Optional.of(tag));
        when(experienceRepo.save(any(ExperienceEntry.class))).thenAnswer(inv -> {
            ExperienceEntry e = inv.getArgument(0);
            e.setId(savedEntryId);
            return e;
        });
        when(highlightRepo.save(any(TimelineHighlight.class))).thenAnswer(inv -> {
            TimelineHighlight h = inv.getArgument(0);
            h.setId(savedHighlightId);
            return h;
        });

        HighlightResponse resp = service.upsertHighlight(userId, date, new UpsertHighlightRequest("Shipped timeline", "Asia/Kolkata"));

        assertNotNull(resp.highlight());
        assertEquals(savedHighlightId, resp.highlight().id());
        assertEquals("Shipped timeline", resp.highlight().text());
        assertEquals("day-highlight", resp.highlight().tag());

        ArgumentCaptor<ExperienceEntry> entryCaptor = ArgumentCaptor.forClass(ExperienceEntry.class);
        verify(experienceRepo).save(entryCaptor.capture());
        ExperienceEntry saved = entryCaptor.getValue();
        assertFalse(saved.isClientEncrypted());
        assertFalse(saved.isSensitive());
        assertEquals("Shipped timeline", saved.getMarkdownContent());
        assertTrue(saved.getTags().contains(tag));
        assertEquals(date.atTime(12, 0).atZone(ZoneId.of("Asia/Kolkata")).toInstant(), saved.getTimestamp());
        verify(dirtyTracker).markDirty(userId);
    }

    @Test
    void createEventCreatesLinkedTaskOnlyWhenNotHoliday() {
        UUID userId = UUID.randomUUID();
        LocalDate date = LocalDate.of(2026, 12, 30);
        UUID eventsCatId = UUID.randomUUID();
        UUID createdTaskId = UUID.randomUUID();

        // Holiday event -> NO task created
        when(eventRepo.save(any(TimelineEvent.class))).thenAnswer(inv -> {
            TimelineEvent ev = inv.getArgument(0);
            ev.setId(UUID.randomUUID());
            return ev;
        });

        TimelineEventResponse holidayResp = service.createEvent(
                userId, new CreateTimelineEventRequest(date, "New Year Prep Off", true, "Asia/Kolkata"));
        assertTrue(holidayResp.isHoliday());
        assertNull(holidayResp.linkedTaskId());
        verify(taskItemRepo, never()).save(any());

        // Non-holiday event -> creates Events category if missing + linked MEDIUM TaskItem
        when(taskCategoryRepo.findByUserIdOrderByCreatedAtAsc(userId)).thenReturn(List.of());
        when(taskCategoryRepo.save(any(TaskCategory.class))).thenAnswer(inv -> {
            TaskCategory c = inv.getArgument(0);
            c.setId(eventsCatId);
            return c;
        });
        when(taskItemRepo.save(any(TaskItem.class))).thenAnswer(inv -> {
            TaskItem t = inv.getArgument(0);
            t.setId(createdTaskId);
            return t;
        });

        TimelineEventResponse eventResp = service.createEvent(
                userId, new CreateTimelineEventRequest(date, "Team Review", false, "Asia/Kolkata"));
        assertFalse(eventResp.isHoliday());
        assertEquals(createdTaskId, eventResp.linkedTaskId());

        ArgumentCaptor<TaskItem> taskCaptor = ArgumentCaptor.forClass(TaskItem.class);
        verify(taskItemRepo, times(1)).save(taskCaptor.capture());
        TaskItem savedTask = taskCaptor.getValue();
        assertEquals(eventsCatId, savedTask.getCategoryId());
        assertEquals(Priority.MEDIUM, savedTask.getPriority());
        assertEquals(Status.TODO, savedTask.getStatus());
        assertTrue(savedTask.getAllowReschedule());
        assertEquals(30, savedTask.getEstimatedMinutes());
        verify(dirtyTracker, times(2)).markDirty(userId);
    }

    @Test
    void deleteEventDeletesLinkedTaskOnlyIfStillTodo() {
        UUID userId = UUID.randomUUID();
        UUID todoEventId = UUID.randomUUID();
        UUID todoTaskId = UUID.randomUUID();
        UUID activeEventId = UUID.randomUUID();
        UUID activeTaskId = UUID.randomUUID();

        TimelineEvent todoEvent = TimelineEvent.builder()
                .id(todoEventId).userId(userId).linkedTaskId(todoTaskId).build();
        TaskItem todoTask = TaskItem.builder()
                .id(todoTaskId).userId(userId).status(Status.TODO).build();

        when(eventRepo.findByIdAndUserId(todoEventId, userId)).thenReturn(Optional.of(todoEvent));
        when(taskItemRepo.findByIdAndUserId(todoTaskId, userId)).thenReturn(Optional.of(todoTask));

        service.deleteEvent(userId, todoEventId);
        verify(taskItemRepo).delete(todoTask);
        verify(eventRepo).delete(todoEvent);

        TimelineEvent activeEvent = TimelineEvent.builder()
                .id(activeEventId).userId(userId).linkedTaskId(activeTaskId).build();
        TaskItem inProgressTask = TaskItem.builder()
                .id(activeTaskId).userId(userId).status(Status.IN_PROGRESS).build();

        when(eventRepo.findByIdAndUserId(activeEventId, userId)).thenReturn(Optional.of(activeEvent));
        when(taskItemRepo.findByIdAndUserId(activeTaskId, userId)).thenReturn(Optional.of(inProgressTask));

        service.deleteEvent(userId, activeEventId);
        verify(taskItemRepo, never()).delete(inProgressTask);
        verify(eventRepo).delete(activeEvent);
        verify(dirtyTracker, times(2)).markDirty(userId);
    }

    @Test
    void createTaskRejectsPastDateAndCreatesFutureTaskWithFallbackCategory() {
        UUID userId = UUID.randomUUID();
        ZoneId ist = ZoneId.of("Asia/Kolkata");
        LocalDate yesterday = LocalDate.now(ist).minusDays(1);
        LocalDate tomorrow = LocalDate.now(ist).plusDays(1);

        IllegalArgumentException ex = assertThrows(IllegalArgumentException.class, () ->
                service.createTask(userId, new CreateTimelineTaskRequest(yesterday, "Too late", Priority.HIGH, 45, "Asia/Kolkata")));
        assertTrue(ex.getMessage().toLowerCase().contains("past"));
        verify(taskItemRepo, never()).save(any());

        UUID generalCatId = UUID.randomUUID();
        UUID taskId = UUID.randomUUID();
        when(taskCategoryRepo.findByUserIdOrderByCreatedAtAsc(userId)).thenReturn(List.of());
        when(taskCategoryRepo.save(any(TaskCategory.class))).thenAnswer(inv -> {
            TaskCategory c = inv.getArgument(0);
            c.setId(generalCatId);
            return c;
        });
        when(taskItemRepo.save(any(TaskItem.class))).thenAnswer(inv -> {
            TaskItem t = inv.getArgument(0);
            t.setId(taskId);
            return t;
        });

        TimelineTaskDto resp = service.createTask(
                userId, new CreateTimelineTaskRequest(tomorrow, "Write specs", Priority.HIGH, null, "Asia/Kolkata"));
        assertEquals(taskId, resp.id());
        assertEquals("HIGH", resp.priority());
        assertEquals("TODO", resp.status());
        assertFalse(resp.done());
        assertFalse(resp.fromEvent());

        ArgumentCaptor<TaskItem> taskCaptor = ArgumentCaptor.forClass(TaskItem.class);
        verify(taskItemRepo).save(taskCaptor.capture());
        assertEquals(30, taskCaptor.getValue().getEstimatedMinutes());
        assertTrue(taskCaptor.getValue().getAllowReschedule());
        verify(dirtyTracker).markDirty(userId);
    }
}
