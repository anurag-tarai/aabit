package com.aabit.backend.tasks.dto;

import com.aabit.backend.tasks.entity.TaskItem.Priority;
import com.aabit.backend.tasks.entity.TaskItem.Status;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

public class TaskDtos {

    public enum GateType { NONE, HIGH_OVERDUE, MEDIUM_DEBT, LOW_DEBT }

    public record CreateCategoryRequest(
            @NotBlank(message = "Category name is required") String name,
            String color
    ) {}

    public record CategoryResponse(
            UUID id,
            String name,
            String color,
            long totalTasks,
            long doneTasks
    ) {}

    public record CreateTaskRequest(
            @NotNull(message = "Category is required") UUID categoryId,
            @NotBlank(message = "Task title is required") String title,
            @NotNull(message = "Priority is required") Priority priority,
            @NotNull(message = "Deadline is required") OffsetDateTime deadline,
            @NotNull(message = "Estimated minutes is required")
            @Min(value = 1, message = "Estimated minutes must be at least 1")
            Integer estimatedMinutes,
            Boolean allowReschedule
    ) {}

    public record PauseTaskRequest(String reason) {}

    public record CompleteTaskRequest(String note) {}

    public record UpdateTaskRequest(
            @NotNull(message = "Category is required") UUID categoryId,
            @NotBlank(message = "Task title is required") String title,
            @NotNull(message = "Priority is required") Priority priority,
            @NotNull(message = "Deadline is required") OffsetDateTime deadline,
            @NotNull(message = "Estimated minutes is required")
            @Min(value = 1, message = "Estimated minutes must be at least 1")
            Integer estimatedMinutes
    ) {}

    public record CreateSubtaskRequest(
            @NotBlank(message = "Subtask title is required") String title
    ) {}

    public record SubtaskResponse(
            UUID id,
            String title,
            boolean done,
            int sortOrder
    ) {}

    public record TaskResponse(
            UUID id,
            UUID categoryId,
            String categoryName,
            String categoryColor,
            String title,
            Priority priority,
            OffsetDateTime deadline,
            Integer estimatedMinutes,
            Status status,
            long spentSeconds,
            long extraSeconds,
            OffsetDateTime activeSessionStart,
            boolean isPaused,
            OffsetDateTime pauseStartedAt,
            String pauseReason,
            String note,
            OffsetDateTime completedAt,
            boolean completedLate,
            OffsetDateTime createdAt,
            boolean overdue,
            boolean allowedUnderGate,
            boolean allowReschedule,
            List<SubtaskResponse> subtasks
    ) {}

    public record GateStatusResponse(
            boolean locked,
            GateType gateType,
            int overdueHighCount,
            int openHighCount,
            int pendingMediumCount,
            int mediumThreshold,
            int pendingLowCount,
            int lowThreshold,
            int requiredCompletions,
            int completedInGate,
            String message
    ) {}

    public record TasksDashboardResponse(
            List<CategoryResponse> categories,
            List<TaskResponse> tasks,
            GateStatusResponse gate,
            OffsetDateTime serverNow
    ) {}
}
