package com.aabit.backend.timeline.dto;

import com.aabit.backend.tasks.entity.TaskItem.Priority;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public class TimelineDtos {

    public record DefBreakdownDto(
            int habitsPts,
            int tasksPts,
            int roadmapPts,
            int journalPts
    ) {}

    public record HighlightDto(
            UUID id,
            String text,
            String tag
    ) {}

    public record TimelineHabitDto(
            UUID id,
            String name,
            String category,
            boolean noExcuse,
            boolean done
    ) {}

    public record TimelineTaskDto(
            UUID id,
            String title,
            String priority,
            String status,
            boolean done,
            boolean fromEvent
    ) {}

    public record TimelineEventItemDto(
            UUID id,
            String title,
            boolean isHoliday,
            UUID linkedTaskId
    ) {}

    public record TimelineDayDto(
            LocalDate date,
            int dayOfMonth,
            String monthShort,
            String dayOfWeek,
            boolean isToday,
            boolean isPast,
            boolean isFuture,
            boolean isWeekend,
            boolean isHoliday,
            int defScore,
            DefBreakdownDto defBreakdown,
            int roadmapMinutes,
            int journalCount,
            HighlightDto highlight,
            List<TimelineHabitDto> habits,
            List<TimelineTaskDto> tasks,
            List<TimelineEventItemDto> events
    ) {}

    public record TimelineRangeResponse(
            LocalDate from,
            LocalDate to,
            LocalDate today,
            String timezone,
            List<TimelineDayDto> days
    ) {}

    public record UpsertHighlightRequest(
            String text,
            String tz
    ) {}

    public record HighlightResponse(
            HighlightDto highlight
    ) {}

    public record CreateTimelineEventRequest(
            @NotNull(message = "Event date is required")
            LocalDate date,
            @NotBlank(message = "Event title is required")
            @Size(max = 200, message = "Event title must be at most 200 characters")
            String title,
            boolean isHoliday,
            String tz
    ) {}

    public record TimelineEventResponse(
            UUID id,
            LocalDate date,
            String title,
            boolean isHoliday,
            UUID linkedTaskId
    ) {}

    public record CreateTimelineTaskRequest(
            @NotNull(message = "Task date is required")
            LocalDate date,
            @NotBlank(message = "Task title is required")
            @Size(max = 255, message = "Task title must be at most 255 characters")
            String title,
            @NotNull(message = "Priority is required")
            Priority priority,
            Integer estimatedMinutes,
            String tz
    ) {}
}
