package com.aabit.backend.tracker.service;

import com.aabit.backend.backup.BackupDirtyTracker;
import com.aabit.backend.tracker.dto.TrackerDtos.*;
import com.aabit.backend.tracker.entity.ArcRule;
import com.aabit.backend.tracker.entity.TrackerDailyLog;
import com.aabit.backend.tracker.entity.TrackerHabit;
import com.aabit.backend.tracker.entity.TrackerTemplate;
import com.aabit.backend.tracker.repository.ArcRuleRepository;
import com.aabit.backend.tracker.repository.TrackerDailyLogRepository;
import com.aabit.backend.tracker.repository.TrackerHabitRepository;
import com.aabit.backend.tracker.repository.TrackerTemplateRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.util.*;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class TrackerService {

    private final TrackerTemplateRepository templateRepo;
    private final TrackerHabitRepository habitRepo;
    private final TrackerDailyLogRepository logRepo;
    private final ArcRuleRepository ruleRepo;
    private final BackupDirtyTracker dirtyTracker;

    @Transactional(readOnly = true)
    public WeekViewResponse getWeekView(UUID userId, LocalDate anyDateInWeek, UUID requestedTemplateId) {
        LocalDate anchor = anyDateInWeek != null ? anyDateInWeek : LocalDate.now();
        LocalDate weekStart = anchor.with(DayOfWeek.MONDAY);
        LocalDate weekEnd = weekStart.plusDays(6);

        List<TrackerTemplate> allVersions = templateRepo.findByUserIdOrderByCreatedAtDesc(userId);
        if (allVersions.isEmpty()) {
            return new WeekViewResponse(null, List.of(), weekStart, weekEnd, List.of(), 0, 0, 0, List.of());
        }

        TrackerTemplate selected = requestedTemplateId != null
                ? templateRepo.findByIdAndUserId(requestedTemplateId, userId)
                        .orElseThrow(() -> new IllegalArgumentException("Tracker template not found."))
                : allVersions.stream()
                        .filter(t -> Boolean.TRUE.equals(t.getIsActive()))
                        .findFirst()
                        .orElse(allVersions.get(0));

        List<TrackerHabit> habits = habitRepo.findByTemplateIdOrderBySortOrderAsc(selected.getId());
        List<UUID> habitIds = habits.stream().map(TrackerHabit::getId).toList();

        LocalDate today = LocalDate.now();
        LocalDate yesterday = today.minusDays(1);
        LocalDate queryEnd = today.isAfter(weekEnd) ? today : weekEnd;
        LocalDate queryStart = yesterday.isBefore(weekStart) ? yesterday : weekStart;
        if (today.isBefore(queryStart)) queryStart = today;

        List<TrackerDailyLog> logs = habitIds.isEmpty()
                ? List.of()
                : logRepo.findByUserIdAndHabitIdInAndLogDateBetween(userId, habitIds, queryStart, queryEnd);

        Map<UUID, Map<LocalDate, Boolean>> logMap = new HashMap<>();
        for (TrackerDailyLog entry : logs) {
            logMap.computeIfAbsent(entry.getHabitId(), k -> new HashMap<>())
                    .put(entry.getLogDate(), Boolean.TRUE.equals(entry.getCompleted()));
        }

        int elapsedDays = 0;
        for (int i = 0; i < 7; i++) {
            if (!weekStart.plusDays(i).isAfter(today)) {
                elapsedDays++;
            }
        }

        int totalOnes = 0;
        int totalCells = 0;
        int todayDone = 0;
        List<HabitRowResponse> rows = new ArrayList<>(habits.size());
        List<String> brokenNoExcuse = new ArrayList<>();
        boolean templateExistedYesterday = selected.getCreatedAt() == null
                || !selected.getCreatedAt().toLocalDate().isAfter(yesterday);

        for (TrackerHabit h : habits) {
            Map<LocalDate, Boolean> habitLogs = logMap.getOrDefault(h.getId(), Map.of());
            Map<String, Boolean> checks = new LinkedHashMap<>();
            int doneDays = 0;

            for (int i = 0; i < 7; i++) {
                LocalDate d = weekStart.plusDays(i);
                boolean done = Boolean.TRUE.equals(habitLogs.get(d));
                checks.put(d.toString(), done);
                if (done) doneDays++;
            }

            if (Boolean.TRUE.equals(habitLogs.get(today))) {
                todayDone++;
            }

            boolean isNoExcuse = Boolean.TRUE.equals(h.getNoExcuse());
            boolean brokenWarning = isNoExcuse
                    && Boolean.TRUE.equals(selected.getIsActive())
                    && templateExistedYesterday
                    && !Boolean.TRUE.equals(habitLogs.get(yesterday))
                    && !Boolean.TRUE.equals(habitLogs.get(today));
            if (brokenWarning) {
                brokenNoExcuse.add(h.getName());
            }

            int denom = Math.max(elapsedDays, doneDays);
            if (denom == 0) denom = 7;
            int pct = (int) Math.round((doneDays * 100.0) / denom);

            totalOnes += doneDays;
            totalCells += denom;

            rows.add(new HabitRowResponse(
                    h.getId(),
                    h.getCategory(),
                    h.getName(),
                    h.getSortOrder(),
                    isNoExcuse,
                    brokenWarning,
                    checks,
                    doneDays,
                    denom,
                    pct
            ));
        }

        int overallPct = totalCells > 0 ? (int) Math.round((totalOnes * 100.0) / totalCells) : 0;
        List<TemplateSummary> summaries = allVersions.stream().map(this::toSummary).toList();

        return new WeekViewResponse(
                toSummary(selected),
                summaries,
                weekStart,
                weekEnd,
                rows,
                overallPct,
                todayDone,
                habits.size(),
                brokenNoExcuse
        );
    }

    @Transactional
    public TemplateSummary createFreshTracker(UUID userId, CreateTrackerRequest req) {
        deactivateAll(userId);
        TrackerTemplate template = templateRepo.save(TrackerTemplate.builder()
                .userId(userId)
                .lineageId(UUID.randomUUID())
                .version(1)
                .title(req.title().trim())
                .isActive(true)
                .build());

        saveHabits(template.getId(), req.habits());
        dirtyTracker.markDirty(userId);
        return toSummary(template);
    }

    @Transactional
    public TemplateSummary forkActiveTracker(UUID userId, CreateTrackerRequest req) {
        TrackerTemplate current = templateRepo.findFirstByUserIdAndIsActiveTrueOrderByCreatedAtDesc(userId)
                .orElse(null);

        if (current == null) {
            return createFreshTracker(userId, req);
        }

        List<TrackerHabit> oldHabits = habitRepo.findByTemplateIdOrderBySortOrderAsc(current.getId());
        Map<String, TrackerHabit> oldByName = oldHabits.stream()
                .collect(Collectors.toMap(h -> h.getName().trim().toLowerCase(), h -> h, (a, b) -> a));

        List<TrackerTemplate> lineage = templateRepo.findByUserIdAndLineageIdOrderByVersionDesc(userId, current.getLineageId());
        int nextVersion = lineage.isEmpty() ? current.getVersion() + 1 : lineage.get(0).getVersion() + 1;

        deactivateAll(userId);

        TrackerTemplate nextTemplate = templateRepo.save(TrackerTemplate.builder()
                .userId(userId)
                .lineageId(current.getLineageId())
                .version(nextVersion)
                .title(req.title().trim())
                .isActive(true)
                .build());

        List<TrackerHabit> newHabits = saveHabits(nextTemplate.getId(), req.habits());

        // Preserve historical checkmarks for matching habit names into the new version without mutating old versions
        List<UUID> oldIds = oldHabits.stream().map(TrackerHabit::getId).toList();
        if (!oldIds.isEmpty()) {
            List<TrackerDailyLog> oldLogs = logRepo.findByUserId(userId).stream()
                    .filter(l -> oldIds.contains(l.getHabitId()) && Boolean.TRUE.equals(l.getCompleted()))
                    .toList();
            Map<UUID, List<TrackerDailyLog>> logsByOldHabit = oldLogs.stream()
                    .collect(Collectors.groupingBy(TrackerDailyLog::getHabitId));

            List<TrackerDailyLog> copiedLogs = new ArrayList<>();
            for (TrackerHabit nh : newHabits) {
                TrackerHabit match = oldByName.get(nh.getName().trim().toLowerCase());
                if (match != null) {
                    for (TrackerDailyLog ol : logsByOldHabit.getOrDefault(match.getId(), List.of())) {
                        copiedLogs.add(TrackerDailyLog.builder()
                                .userId(userId)
                                .habitId(nh.getId())
                                .templateVersion(nextVersion)
                                .logDate(ol.getLogDate())
                                .completed(true)
                                .build());
                    }
                }
            }
            if (!copiedLogs.isEmpty()) {
                logRepo.saveAll(copiedLogs);
            }
        }

        dirtyTracker.markDirty(userId);
        return toSummary(nextTemplate);
    }

    @Transactional(readOnly = true)
    public NoExcuseStatusResponse getNoExcuseStatus(UUID userId) {
        TrackerTemplate active = templateRepo.findFirstByUserIdAndIsActiveTrueOrderByCreatedAtDesc(userId)
                .orElse(null);
        if (active == null) {
            return new NoExcuseStatusResponse(false, List.of());
        }
        LocalDate today = LocalDate.now();
        LocalDate yesterday = today.minusDays(1);
        if (active.getCreatedAt() != null && active.getCreatedAt().toLocalDate().isAfter(yesterday)) {
            return new NoExcuseStatusResponse(false, List.of());
        }

        List<TrackerHabit> noExcuseHabits = habitRepo.findByTemplateIdOrderBySortOrderAsc(active.getId()).stream()
                .filter(h -> Boolean.TRUE.equals(h.getNoExcuse()))
                .toList();
        if (noExcuseHabits.isEmpty()) {
            return new NoExcuseStatusResponse(false, List.of());
        }

        List<UUID> ids = noExcuseHabits.stream().map(TrackerHabit::getId).toList();
        List<TrackerDailyLog> logs = logRepo.findByUserIdAndHabitIdInAndLogDateBetween(userId, ids, yesterday, today);
        Map<UUID, Set<LocalDate>> doneDates = new HashMap<>();
        for (TrackerDailyLog l : logs) {
            if (Boolean.TRUE.equals(l.getCompleted())) {
                doneDates.computeIfAbsent(l.getHabitId(), k -> new HashSet<>()).add(l.getLogDate());
            }
        }

        List<String> broken = new ArrayList<>();
        for (TrackerHabit h : noExcuseHabits) {
            Set<LocalDate> dates = doneDates.getOrDefault(h.getId(), Set.of());
            if (!dates.contains(yesterday) && !dates.contains(today)) {
                broken.add(h.getName());
            }
        }
        return new NoExcuseStatusResponse(!broken.isEmpty(), broken);
    }

    @Transactional
    public boolean toggleNoExcuse(UUID userId, UUID habitId) {
        TrackerHabit habit = habitRepo.findById(habitId)
                .orElseThrow(() -> new IllegalArgumentException("Habit not found."));
        TrackerTemplate template = templateRepo.findByIdAndUserId(habit.getTemplateId(), userId)
                .orElseThrow(() -> new IllegalArgumentException("Tracker template not found."));
        if (!Boolean.TRUE.equals(template.getIsActive())) {
            throw new IllegalStateException("Archived tracker versions are immutable.");
        }
        boolean next = !Boolean.TRUE.equals(habit.getNoExcuse());
        habit.setNoExcuse(next);
        habitRepo.save(habit);
        dirtyTracker.markDirty(userId);
        return next;
    }

    @Transactional
    public boolean toggleHabit(UUID userId, ToggleHabitRequest req) {
        TrackerHabit habit = habitRepo.findById(req.habitId())
                .orElseThrow(() -> new IllegalArgumentException("Habit not found."));
        TrackerTemplate template = templateRepo.findByIdAndUserId(habit.getTemplateId(), userId)
                .orElseThrow(() -> new IllegalArgumentException("Tracker template not found."));

        if (!Boolean.TRUE.equals(template.getIsActive())) {
            throw new IllegalStateException("LOCKED: Archived tracker versions are immutable. Switch to the active version.");
        }

        Optional<TrackerDailyLog> existing = logRepo.findByUserIdAndHabitIdAndLogDate(userId, habit.getId(), req.logDate());
        boolean newState;
        if (existing.isPresent()) {
            TrackerDailyLog log = existing.get();
            newState = !Boolean.TRUE.equals(log.getCompleted());
            log.setCompleted(newState);
            logRepo.save(log);
        } else {
            newState = true;
            logRepo.save(TrackerDailyLog.builder()
                    .userId(userId)
                    .habitId(habit.getId())
                    .templateVersion(template.getVersion())
                    .logDate(req.logDate())
                    .completed(true)
                    .build());
        }

        dirtyTracker.markDirty(userId);
        return newState;
    }

    @Transactional
    public void deleteTemplate(UUID userId, UUID templateId) {
        TrackerTemplate template = templateRepo.findByIdAndUserId(templateId, userId)
                .orElseThrow(() -> new IllegalArgumentException("Tracker template not found."));
        boolean wasActive = Boolean.TRUE.equals(template.getIsActive());
        templateRepo.delete(template);
        if (wasActive) {
            templateRepo.findByUserIdOrderByCreatedAtDesc(userId).stream()
                    .findFirst()
                    .ifPresent(next -> {
                        next.setIsActive(true);
                        templateRepo.save(next);
                    });
        }
        dirtyTracker.markDirty(userId);
    }

    @Transactional(readOnly = true)
    public List<RuleResponse> getRules(UUID userId) {
        return ruleRepo.findByUserIdOrderByRuleGroupAscSortOrderAsc(userId).stream()
                .map(r -> new RuleResponse(r.getId(), r.getRuleGroup(), r.getContent(), r.getSortOrder()))
                .toList();
    }

    @Transactional
    public List<RuleResponse> saveRules(UUID userId, SaveRulesRequest req) {
        for (RuleItem item : req.rules()) {
            if (item.content() == null || item.content().trim().isEmpty()) {
                throw new IllegalArgumentException("Rule content cannot be blank.");
            }
        }
        ruleRepo.deleteByUserId(userId);
        List<ArcRule> saved = new ArrayList<>();
        int idx = 0;
        for (RuleItem item : req.rules()) {
            saved.add(ArcRule.builder()
                    .userId(userId)
                    .ruleGroup(item.ruleGroup().trim().toUpperCase())
                    .content(item.content().trim())
                    .sortOrder(idx++)
                    .build());
        }
        List<ArcRule> persisted = ruleRepo.saveAll(saved);
        dirtyTracker.markDirty(userId);
        return persisted.stream()
                .map(r -> new RuleResponse(r.getId(), r.getRuleGroup(), r.getContent(), r.getSortOrder()))
                .toList();
    }

    private void deactivateAll(UUID userId) {
        List<TrackerTemplate> templates = templateRepo.findByUserIdOrderByCreatedAtDesc(userId);
        for (TrackerTemplate t : templates) {
            if (Boolean.TRUE.equals(t.getIsActive())) {
                t.setIsActive(false);
            }
        }
        templateRepo.saveAll(templates);
    }

    private List<TrackerHabit> saveHabits(UUID templateId, List<HabitInput> inputs) {
        List<TrackerHabit> habits = new ArrayList<>(inputs.size());
        for (int i = 0; i < inputs.size(); i++) {
            HabitInput in = inputs.get(i);
            habits.add(TrackerHabit.builder()
                    .templateId(templateId)
                    .category(in.category().trim().toUpperCase())
                    .name(in.name().trim())
                    .sortOrder(i)
                    .noExcuse(Boolean.TRUE.equals(in.noExcuse()))
                    .build());
        }
        return habitRepo.saveAll(habits);
    }

    private TemplateSummary toSummary(TrackerTemplate t) {
        return new TemplateSummary(
                t.getId(),
                t.getLineageId(),
                t.getVersion(),
                t.getTitle(),
                Boolean.TRUE.equals(t.getIsActive()),
                t.getCreatedAt()
        );
    }
}
