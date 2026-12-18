package com.aabit.backend.tracker.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class TrackerDtos {

    public record HabitInput(
            @NotBlank(message = "Category is required") String category,
            @NotBlank(message = "Habit name is required") String name,
            Boolean noExcuse
    ) {}

    public record CreateTrackerRequest(
            @NotBlank(message = "Tracker title is required") String title,
            @NotEmpty(message = "At least one habit is required") @Valid List<HabitInput> habits
    ) {}

    public record ToggleHabitRequest(
            @NotNull(message = "habitId is required") UUID habitId,
            @NotNull(message = "logDate is required") LocalDate logDate
    ) {}

    public record RuleItem(
            @NotBlank(message = "Rule group is required") String ruleGroup,
            @NotBlank(message = "Rule content is required") String content
    ) {}

    public record SaveRulesRequest(
            @NotNull List<@Valid RuleItem> rules
    ) {}

    public record HabitRowResponse(
            UUID id,
            String category,
            String name,
            int sortOrder,
            boolean noExcuse,
            boolean brokenWarning,
            Map<String, Boolean> checks,
            int doneDays,
            int totalDays,
            int pct
    ) {}

    public record TemplateSummary(
            UUID id,
            UUID lineageId,
            int version,
            String title,
            boolean isActive,
            OffsetDateTime createdAt
    ) {}

    public record WeekViewResponse(
            TemplateSummary activeTemplate,
            List<TemplateSummary> versions,
            LocalDate weekStart,
            LocalDate weekEnd,
            List<HabitRowResponse> rows,
            int overallPct,
            int todayDone,
            int totalHabits,
            List<String> brokenNoExcuseHabits
    ) {}

    public record NoExcuseStatusResponse(
            boolean redWarning,
            List<String> brokenHabits
    ) {}

    public record RuleResponse(
            UUID id,
            String ruleGroup,
            String content,
            int sortOrder
    ) {}
}
