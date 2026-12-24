package com.aabit.backend.timeline.service;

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
import com.aabit.backend.tracker.entity.TrackerDailyLog;
import com.aabit.backend.tracker.entity.TrackerHabit;
import com.aabit.backend.tracker.entity.TrackerTemplate;
import com.aabit.backend.tracker.repository.TrackerDailyLogRepository;
import com.aabit.backend.tracker.repository.TrackerHabitRepository;
import com.aabit.backend.tracker.repository.TrackerTemplateRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.*;
import java.time.format.TextStyle;
import java.time.temporal.ChronoUnit;
import java.util.*;

@Service
@RequiredArgsConstructor
public class TimelineService {

    public static final String DEFAULT_TIMEZONE = "Asia/Kolkata";
    public static final String DAY_HIGHLIGHT_TAG = TimelineHighlight.FIXED_TAG;
    private static final int MAX_SPAN_DAYS = 90;
    private static final String EVENTS_CATEGORY_NAME = "Events";
    private static final String EVENTS_CATEGORY_COLOR = "#A78BFA";
    private static final String GENERAL_CATEGORY_NAME = "General";
    private static final String GENERAL_CATEGORY_COLOR = "#4ADE80";

    private final TrackerTemplateRepository templateRepo;
    private final TrackerHabitRepository habitRepo;
    private final TrackerDailyLogRepository dailyLogRepo;
    private final TaskItemRepository taskItemRepo;
    private final TaskCategoryRepository taskCategoryRepo;
    private final RoadmapActivityLogRepository roadmapActivityRepo;
    private final ExperienceRepository experienceRepo;
    private final TagRepository tagRepo;
    private final UserRepository userRepo;
    private final TimelineEventRepository eventRepo;
    private final TimelineHighlightRepository highlightRepo;
    private final BackupDirtyTracker dirtyTracker;

    @Transactional(readOnly = true)
    public TimelineRangeResponse getTimeline(UUID userId, LocalDate from, LocalDate to, String tz) {
        ZoneId zone = resolveZone(tz);
        LocalDate today = LocalDate.now(zone);

        LocalDate resolvedFrom = from != null ? from : today.minusDays(14);
        LocalDate resolvedTo = to != null ? to : today.plusDays(14);

        if (resolvedFrom.isAfter(resolvedTo)) {
            LocalDate tmp = resolvedFrom;
            resolvedFrom = resolvedTo;
            resolvedTo = tmp;
        }
        if (ChronoUnit.DAYS.between(resolvedFrom, resolvedTo) > MAX_SPAN_DAYS - 1) {
            resolvedTo = resolvedFrom.plusDays(MAX_SPAN_DAYS - 1);
        }

        // Batch-fetch all data sources (zero N+1)
        Optional<TrackerTemplate> activeTemplate = templateRepo
                .findFirstByUserIdAndIsActiveTrueOrderByCreatedAtDesc(userId);
        List<TrackerHabit> habits = activeTemplate
                .map(t -> habitRepo.findByTemplateIdOrderBySortOrderAsc(t.getId()))
                .orElse(List.of());
        List<UUID> habitIds = habits.stream().map(TrackerHabit::getId).toList();

        List<TrackerDailyLog> dailyLogs = habitIds.isEmpty()
                ? List.of()
                : dailyLogRepo.findByUserIdAndHabitIdInAndLogDateBetween(userId, habitIds, resolvedFrom, resolvedTo);
        Map<LocalDate, Set<UUID>> doneHabitIdsByDate = new HashMap<>();
        for (TrackerDailyLog log : dailyLogs) {
            if (Boolean.TRUE.equals(log.getCompleted())) {
                doneHabitIdsByDate
                        .computeIfAbsent(log.getLogDate(), k -> new HashSet<>())
                        .add(log.getHabitId());
            }
        }

        List<TaskItem> allTasks = taskItemRepo.findByUserIdOrderByDeadlineAsc(userId);
        Map<LocalDate, List<TaskItem>> tasksByDate = new HashMap<>();
        for (TaskItem task : allTasks) {
            if (task.getDeadline() == null) continue;
            LocalDate taskDate = task.getDeadline().atZoneSameInstant(zone).toLocalDate();
            if (!taskDate.isBefore(resolvedFrom) && !taskDate.isAfter(resolvedTo)) {
                tasksByDate.computeIfAbsent(taskDate, k -> new ArrayList<>()).add(task);
            }
        }

        List<RoadmapActivityLog> roadmapLogs = roadmapActivityRepo.findByUserIdOrderByStartedAtDesc(userId);
        Map<LocalDate, Integer> roadmapMinutesByDate = new HashMap<>();
        for (RoadmapActivityLog log : roadmapLogs) {
            if (log.getStartedAt() == null) continue;
            LocalDate logDate = log.getStartedAt().atZoneSameInstant(zone).toLocalDate();
            if (!logDate.isBefore(resolvedFrom) && !logDate.isAfter(resolvedTo)) {
                int mins = log.getDurationMinutes() != null ? Math.max(0, log.getDurationMinutes()) : 0;
                roadmapMinutesByDate.merge(logDate, mins, Integer::sum);
            }
        }

        Instant rangeStart = resolvedFrom.atStartOfDay(zone).toInstant();
        Instant rangeEnd = resolvedTo.plusDays(1).atStartOfDay(zone).toInstant();
        List<ExperienceEntry> entries = experienceRepo.findActiveByUserIdAndTimestampBetween(userId, rangeStart, rangeEnd);
        Map<LocalDate, Integer> journalCountByDate = new HashMap<>();
        for (ExperienceEntry entry : entries) {
            if (entry.getTimestamp() == null) continue;
            LocalDate entryDate = entry.getTimestamp().atZone(zone).toLocalDate();
            if (!entryDate.isBefore(resolvedFrom) && !entryDate.isAfter(resolvedTo)) {
                journalCountByDate.merge(entryDate, 1, Integer::sum);
            }
        }

        List<TimelineHighlight> highlights = highlightRepo
                .findByUserIdAndHighlightDateBetweenOrderByHighlightDateAsc(userId, resolvedFrom, resolvedTo);
        Map<LocalDate, TimelineHighlight> highlightsByDate = new HashMap<>();
        for (TimelineHighlight h : highlights) {
            highlightsByDate.put(h.getHighlightDate(), h);
        }

        List<TimelineEvent> events = eventRepo
                .findByUserIdAndEventDateBetweenOrderByEventDateAscCreatedAtAsc(userId, resolvedFrom, resolvedTo);
        Map<LocalDate, List<TimelineEvent>> eventsByDate = new HashMap<>();
        Set<UUID> eventLinkedTaskIds = new HashSet<>();
        for (TimelineEvent ev : events) {
            eventsByDate.computeIfAbsent(ev.getEventDate(), k -> new ArrayList<>()).add(ev);
            if (ev.getLinkedTaskId() != null) {
                eventLinkedTaskIds.add(ev.getLinkedTaskId());
            }
        }

        List<TimelineDayDto> days = new ArrayList<>();
        for (LocalDate d = resolvedFrom; !d.isAfter(resolvedTo); d = d.plusDays(1)) {
            DayOfWeek dow = d.getDayOfWeek();
            boolean isWeekend = dow == DayOfWeek.SATURDAY || dow == DayOfWeek.SUNDAY;

            List<TimelineEvent> dayEvents = eventsByDate.getOrDefault(d, List.of());
            boolean isHoliday = dayEvents.stream().anyMatch(e -> Boolean.TRUE.equals(e.getIsHoliday()));

            Set<UUID> doneIds = doneHabitIdsByDate.getOrDefault(d, Set.of());
            int doneHabits = 0;
            List<TimelineHabitDto> habitDtos = new ArrayList<>(habits.size());
            for (TrackerHabit h : habits) {
                boolean done = doneIds.contains(h.getId());
                if (done) doneHabits++;
                habitDtos.add(new TimelineHabitDto(
                        h.getId(),
                        h.getName(),
                        h.getCategory(),
                        Boolean.TRUE.equals(h.getNoExcuse()),
                        done
                ));
            }

            List<TaskItem> dayTasks = tasksByDate.getOrDefault(d, List.of());
            int doneTasks = 0;
            List<TimelineTaskDto> taskDtos = new ArrayList<>(dayTasks.size());
            for (TaskItem t : dayTasks) {
                boolean done = t.getStatus() == Status.DONE;
                if (done) doneTasks++;
                taskDtos.add(new TimelineTaskDto(
                        t.getId(),
                        t.getTitle(),
                        t.getPriority().name(),
                        t.getStatus().name(),
                        done,
                        eventLinkedTaskIds.contains(t.getId())
                ));
            }

            List<TimelineEventItemDto> eventDtos = dayEvents.stream()
                    .map(e -> new TimelineEventItemDto(
                            e.getId(),
                            e.getTitle(),
                            Boolean.TRUE.equals(e.getIsHoliday()),
                            e.getLinkedTaskId()))
                    .toList();

            TimelineHighlight dayHighlight = highlightsByDate.get(d);
            HighlightDto highlightDto = dayHighlight != null
                    ? new HighlightDto(dayHighlight.getId(), dayHighlight.getText(), DAY_HIGHLIGHT_TAG)
                    : null;

            int roadmapMinutes = roadmapMinutesByDate.getOrDefault(d, 0);
            int journalCount = journalCountByDate.getOrDefault(d, 0);

            DefBreakdownDto breakdown = computeDefBreakdown(
                    doneHabits, habits.size(),
                    doneTasks, dayTasks.size(),
                    roadmapMinutes,
                    dayHighlight != null,
                    journalCount
            );
            int defScore = Math.min(100,
                    breakdown.habitsPts() + breakdown.tasksPts() + breakdown.roadmapPts() + breakdown.journalPts());

            days.add(new TimelineDayDto(
                    d,
                    d.getDayOfMonth(),
                    d.getMonth().getDisplayName(TextStyle.SHORT, Locale.ENGLISH),
                    dow.getDisplayName(TextStyle.SHORT, Locale.ENGLISH),
                    d.equals(today),
                    d.isBefore(today),
                    d.isAfter(today),
                    isWeekend,
                    isHoliday,
                    defScore,
                    breakdown,
                    roadmapMinutes,
                    journalCount,
                    highlightDto,
                    habitDtos,
                    taskDtos,
                    eventDtos
            ));
        }

        return new TimelineRangeResponse(resolvedFrom, resolvedTo, today, zone.getId(), days);
    }

    @Transactional
    public HighlightResponse upsertHighlight(UUID userId, LocalDate date, UpsertHighlightRequest req) {
        if (date == null) {
            throw new IllegalArgumentException("Highlight date is required.");
        }
        ZoneId zone = resolveZone(req != null ? req.tz() : null);
        Optional<TimelineHighlight> existingOpt = highlightRepo.findByUserIdAndHighlightDate(userId, date);

        if (req == null || req.text() == null || req.text().isBlank()) {
            if (existingOpt.isPresent()) {
                TimelineHighlight existing = existingOpt.get();
                if (existing.getExperienceEntryId() != null) {
                    experienceRepo.findById(existing.getExperienceEntryId()).ifPresent(entry -> {
                        if (entry.getUser() != null && userId.equals(entry.getUser().getId())) {
                            entry.setDeleted(true);
                            experienceRepo.save(entry);
                        }
                    });
                }
                highlightRepo.delete(existing);
                dirtyTracker.markDirty(userId);
            }
            return new HighlightResponse(null);
        }

        String trimmed = req.text().trim();
        User user = userRepo.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("User not found."));

        Tag highlightTag = tagRepo.findByNameAndUserId(DAY_HIGHLIGHT_TAG, userId)
                .orElseGet(() -> {
                    Tag t = new Tag();
                    t.setName(DAY_HIGHLIGHT_TAG);
                    t.setUser(user);
                    t.setCreatedAt(Instant.now());
                    return tagRepo.save(t);
                });

        TimelineHighlight highlight = existingOpt.orElseGet(() -> TimelineHighlight.builder()
                .userId(userId)
                .highlightDate(date)
                .tag(DAY_HIGHLIGHT_TAG)
                .build());

        ExperienceEntry entry = null;
        if (highlight.getExperienceEntryId() != null) {
            entry = experienceRepo.findById(highlight.getExperienceEntryId())
                    .filter(e -> e.getUser() != null && userId.equals(e.getUser().getId()))
                    .orElse(null);
        }
        if (entry == null) {
            entry = new ExperienceEntry();
            entry.setUser(user);
        }

        entry.setMarkdownContent(trimmed);
        entry.setClientEncrypted(false);
        entry.setSensitive(false);
        entry.setDeleted(false);
        entry.setTimestamp(date.atTime(12, 0).atZone(zone).toInstant());
        if (entry.getTags() == null) {
            entry.setTags(new HashSet<>());
        }
        entry.getTags().add(highlightTag);
        ExperienceEntry savedEntry = experienceRepo.save(entry);

        highlight.setText(trimmed);
        highlight.setTag(DAY_HIGHLIGHT_TAG);
        highlight.setExperienceEntryId(savedEntry.getId());
        TimelineHighlight saved = highlightRepo.save(highlight);

        dirtyTracker.markDirty(userId);
        return new HighlightResponse(new HighlightDto(saved.getId(), saved.getText(), DAY_HIGHLIGHT_TAG));
    }

    @Transactional
    public TimelineEventResponse createEvent(UUID userId, CreateTimelineEventRequest req) {
        if (req == null || req.date() == null) {
            throw new IllegalArgumentException("Event date is required.");
        }
        if (req.title() == null || req.title().isBlank()) {
            throw new IllegalArgumentException("Event title is required.");
        }
        String cleanTitle = req.title().trim();
        if (cleanTitle.length() > 200) {
            throw new IllegalArgumentException("Event title must be at most 200 characters.");
        }

        ZoneId zone = resolveZone(req.tz());
        UUID linkedTaskId = null;

        if (!req.isHoliday()) {
            TaskCategory eventsCategory = findOrCreateCategory(userId, EVENTS_CATEGORY_NAME, EVENTS_CATEGORY_COLOR);
            TaskItem task = TaskItem.builder()
                    .userId(userId)
                    .categoryId(eventsCategory.getId())
                    .title(cleanTitle)
                    .priority(Priority.MEDIUM)
                    .deadline(req.date().atTime(23, 59).atZone(zone).toOffsetDateTime())
                    .estimatedMinutes(30)
                    .status(Status.TODO)
                    .spentSeconds(0L)
                    .extraSeconds(0L)
                    .isPaused(false)
                    .completedLate(false)
                    .allowReschedule(true)
                    .note("")
                    .build();
            linkedTaskId = taskItemRepo.save(task).getId();
        }

        TimelineEvent event = TimelineEvent.builder()
                .userId(userId)
                .eventDate(req.date())
                .title(cleanTitle)
                .isHoliday(req.isHoliday())
                .linkedTaskId(linkedTaskId)
                .build();
        TimelineEvent saved = eventRepo.save(event);

        dirtyTracker.markDirty(userId);
        return new TimelineEventResponse(
                saved.getId(),
                saved.getEventDate(),
                saved.getTitle(),
                Boolean.TRUE.equals(saved.getIsHoliday()),
                saved.getLinkedTaskId()
        );
    }

    @Transactional
    public void deleteEvent(UUID userId, UUID eventId) {
        TimelineEvent event = eventRepo.findByIdAndUserId(eventId, userId)
                .orElseThrow(() -> new IllegalArgumentException("Timeline event not found."));

        if (event.getLinkedTaskId() != null) {
            taskItemRepo.findByIdAndUserId(event.getLinkedTaskId(), userId)
                    .ifPresent(task -> {
                        if (task.getStatus() == Status.TODO) {
                            taskItemRepo.delete(task);
                        }
                    });
        }

        eventRepo.delete(event);
        dirtyTracker.markDirty(userId);
    }

    @Transactional
    public TimelineTaskDto createTask(UUID userId, CreateTimelineTaskRequest req) {
        if (req == null || req.date() == null) {
            throw new IllegalArgumentException("Task date is required.");
        }
        if (req.title() == null || req.title().isBlank()) {
            throw new IllegalArgumentException("Task title is required.");
        }
        if (req.priority() == null) {
            throw new IllegalArgumentException("Priority is required.");
        }
        String cleanTitle = req.title().trim();
        if (cleanTitle.length() > 255) {
            throw new IllegalArgumentException("Task title must be at most 255 characters.");
        }

        ZoneId zone = resolveZone(req.tz());
        LocalDate todayInTz = LocalDate.now(zone);
        if (req.date().isBefore(todayInTz)) {
            throw new IllegalArgumentException("Cannot create a timeline task for a past date.");
        }

        TaskCategory category = taskCategoryRepo.findByUserIdOrderByCreatedAtAsc(userId)
                .stream()
                .findFirst()
                .orElseGet(() -> taskCategoryRepo.save(TaskCategory.builder()
                        .userId(userId)
                        .name(GENERAL_CATEGORY_NAME)
                        .color(GENERAL_CATEGORY_COLOR)
                        .build()));

        int estimatedMinutes = (req.estimatedMinutes() != null && req.estimatedMinutes() > 0)
                ? req.estimatedMinutes()
                : 30;

        TaskItem task = TaskItem.builder()
                .userId(userId)
                .categoryId(category.getId())
                .title(cleanTitle)
                .priority(req.priority())
                .deadline(req.date().atTime(23, 59).atZone(zone).toOffsetDateTime())
                .estimatedMinutes(estimatedMinutes)
                .status(Status.TODO)
                .spentSeconds(0L)
                .extraSeconds(0L)
                .isPaused(false)
                .completedLate(false)
                .allowReschedule(true)
                .note("")
                .build();
        TaskItem saved = taskItemRepo.save(task);

        dirtyTracker.markDirty(userId);
        return new TimelineTaskDto(
                saved.getId(),
                saved.getTitle(),
                saved.getPriority().name(),
                saved.getStatus().name(),
                saved.getStatus() == Status.DONE,
                false
        );
    }

    public static DefBreakdownDto computeDefBreakdown(
            int doneHabits,
            int totalHabits,
            int doneTasks,
            int totalTasks,
            int roadmapMinutes,
            boolean hasHighlight,
            int journalCount
    ) {
        int habitsPts = totalHabits == 0 ? 0 : (int) Math.round((doneHabits * 40.0) / totalHabits);
        int tasksPts = totalTasks == 0 ? 0 : (int) Math.round((doneTasks * 30.0) / totalTasks);
        int roadmapPts = Math.min(15, (int) Math.round((roadmapMinutes * 15.0) / 30.0));
        int journalPts = (hasHighlight || journalCount > 0) ? 15 : 0;
        return new DefBreakdownDto(habitsPts, tasksPts, roadmapPts, journalPts);
    }

    public static ZoneId resolveZone(String tz) {
        if (tz == null || tz.isBlank()) {
            return ZoneId.of(DEFAULT_TIMEZONE);
        }
        try {
            return ZoneId.of(tz.trim());
        } catch (DateTimeException ex) {
            return ZoneId.of(DEFAULT_TIMEZONE);
        }
    }

    private TaskCategory findOrCreateCategory(UUID userId, String name, String color) {
        return taskCategoryRepo.findByUserIdOrderByCreatedAtAsc(userId)
                .stream()
                .filter(c -> c.getName() != null && c.getName().equalsIgnoreCase(name))
                .findFirst()
                .orElseGet(() -> taskCategoryRepo.save(TaskCategory.builder()
                        .userId(userId)
                        .name(name)
                        .color(color)
                        .build()));
    }
}
