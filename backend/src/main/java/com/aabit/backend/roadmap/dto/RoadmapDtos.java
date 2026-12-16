package com.aabit.backend.roadmap.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

public final class RoadmapDtos {

    public record StepInput(
            Integer sprintNum,
            String sprint,
            String day,
            @NotBlank(message = "Step title is required") String title,
            String url,
            String assign
    ) {}

    public record ImportProjectRequest(
            @NotBlank(message = "Project title is required") String title,
            @NotEmpty(message = "At least one step is required") @Valid List<StepInput> steps
    ) {}

    public record LogActivityRequest(
            @NotNull(message = "projectId is required") UUID projectId,
            UUID stepId,
            OffsetDateTime startedAt,
            OffsetDateTime endedAt,
            @Min(value = 1, message = "durationMinutes must be >= 1") int durationMinutes,
            String note
    ) {}

    public record StepResponse(
            UUID id,
            int sprintNum,
            String sprint,
            String day,
            String title,
            String url,
            String assign,
            boolean done,
            int sortOrder
    ) {}

    public record ActivityLogResponse(
            UUID id,
            UUID projectId,
            UUID stepId,
            String stepTitle,
            OffsetDateTime startedAt,
            OffsetDateTime endedAt,
            int durationMinutes,
            String note
    ) {}

    public record ProjectResponse(
            UUID id,
            String title,
            String status,
            OffsetDateTime createdAt,
            OffsetDateTime completedAt,
            int totalMinutes,
            List<StepResponse> steps,
            List<ActivityLogResponse> activityLogs
    ) {}
}
