package com.aabit.backend.roadmap.service;

import com.aabit.backend.backup.BackupDirtyTracker;
import com.aabit.backend.roadmap.dto.RoadmapDtos.*;
import com.aabit.backend.roadmap.entity.RoadmapActivityLog;
import com.aabit.backend.roadmap.entity.RoadmapProject;
import com.aabit.backend.roadmap.entity.RoadmapStep;
import com.aabit.backend.roadmap.repository.RoadmapActivityLogRepository;
import com.aabit.backend.roadmap.repository.RoadmapProjectRepository;
import com.aabit.backend.roadmap.repository.RoadmapStepRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.util.*;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class RoadmapService {

    private final RoadmapProjectRepository projectRepo;
    private final RoadmapStepRepository stepRepo;
    private final RoadmapActivityLogRepository activityRepo;
    private final BackupDirtyTracker dirtyTracker;

    @Transactional(readOnly = true)
    public List<ProjectResponse> listProjects(UUID userId) {
        List<RoadmapProject> projects = projectRepo.findByUserIdOrderByCreatedAtDesc(userId);
        if (projects.isEmpty()) {
            return List.of();
        }
        List<UUID> projectIds = projects.stream().map(RoadmapProject::getId).toList();
        Map<UUID, List<RoadmapStep>> stepsByProject = stepRepo.findByProjectIdInOrderBySortOrderAsc(projectIds)
                .stream().collect(Collectors.groupingBy(RoadmapStep::getProjectId));
        Map<UUID, RoadmapStep> stepLookup = stepsByProject.values().stream()
                .flatMap(List::stream)
                .collect(Collectors.toMap(RoadmapStep::getId, s -> s));

        Map<UUID, List<RoadmapActivityLog>> logsByProject = activityRepo.findByProjectIdInOrderByStartedAtDesc(projectIds)
                .stream().collect(Collectors.groupingBy(RoadmapActivityLog::getProjectId));

        return projects.stream().map(p -> toResponse(
                p,
                stepsByProject.getOrDefault(p.getId(), List.of()),
                logsByProject.getOrDefault(p.getId(), List.of()),
                stepLookup
        )).toList();
    }

    @Transactional
    public ProjectResponse importProject(UUID userId, ImportProjectRequest req) {
        RoadmapProject project = projectRepo.save(RoadmapProject.builder()
                .userId(userId)
                .title(req.title().trim())
                .status("DRAFT")
                .mode(normalizeMode(req.mode()))
                .build());

        List<RoadmapStep> steps = new ArrayList<>(req.steps().size());
        for (int i = 0; i < req.steps().size(); i++) {
            StepInput in = req.steps().get(i);
            int targetMins = (in.targetMinutes() != null && in.targetMinutes() >= 5) ? in.targetMinutes() : 30;
            steps.add(RoadmapStep.builder()
                    .projectId(project.getId())
                    .sprintNum(in.sprintNum() != null ? in.sprintNum() : 1)
                    .sprintLabel(in.sprint() != null && !in.sprint().isBlank() ? in.sprint().trim() : "Sprint 1")
                    .dayRange(in.day() != null && !in.day().isBlank() ? in.day().trim() : "Step " + (i + 1))
                    .title(in.title().trim())
                    .resourceUrl(in.url() != null ? in.url().trim() : "")
                    .assignment(in.assign() != null ? in.assign().trim() : "")
                    .completed(false)
                    .sortOrder(i)
                    .targetMinutes(targetMins)
                    .build());
        }
        List<RoadmapStep> savedSteps = stepRepo.saveAll(steps);
        dirtyTracker.markDirty(userId);
        return toResponse(project, savedSteps, List.of(), Map.of());
    }

    @Transactional
    public ProjectResponse activateProject(UUID userId, UUID projectId) {
        RoadmapProject target = projectRepo.findByIdAndUserId(projectId, userId)
                .orElseThrow(() -> new IllegalArgumentException("Roadmap project not found."));

        target.setStatus("ACTIVE");
        target.setCompletedAt(null);
        RoadmapProject saved = projectRepo.save(target);
        dirtyTracker.markDirty(userId);

        List<RoadmapStep> steps = stepRepo.findByProjectIdOrderBySortOrderAsc(saved.getId());
        Map<UUID, RoadmapStep> lookup = steps.stream().collect(Collectors.toMap(RoadmapStep::getId, s -> s));
        List<RoadmapActivityLog> logs = activityRepo.findByProjectIdInOrderByStartedAtDesc(List.of(saved.getId()));
        return toResponse(saved, steps, logs, lookup);
    }

    @Transactional
    public ProjectResponse toggleStep(UUID userId, UUID stepId) {
        RoadmapStep step = stepRepo.findById(stepId)
                .orElseThrow(() -> new IllegalArgumentException("Roadmap step not found."));
        RoadmapProject project = projectRepo.findByIdAndUserId(step.getProjectId(), userId)
                .orElseThrow(() -> new IllegalArgumentException("Roadmap project not found."));

        if ("DRAFT".equalsIgnoreCase(project.getStatus())) {
            throw new IllegalStateException("FOCUS LOCK: Activate this roadmap before checking off steps.");
        }

        step.setCompleted(!Boolean.TRUE.equals(step.getCompleted()));
        stepRepo.save(step);

        List<RoadmapStep> allSteps = stepRepo.findByProjectIdOrderBySortOrderAsc(project.getId());
        boolean allDone = !allSteps.isEmpty() && allSteps.stream().allMatch(s -> Boolean.TRUE.equals(s.getCompleted()));
        if (allDone) {
            project.setStatus("COMPLETED");
            project.setCompletedAt(OffsetDateTime.now());
        } else if ("COMPLETED".equalsIgnoreCase(project.getStatus())) {
            project.setStatus("ACTIVE");
            project.setCompletedAt(null);
        }
        RoadmapProject savedProject = projectRepo.save(project);
        dirtyTracker.markDirty(userId);

        Map<UUID, RoadmapStep> lookup = allSteps.stream().collect(Collectors.toMap(RoadmapStep::getId, s -> s));
        List<RoadmapActivityLog> logs = activityRepo.findByProjectIdInOrderByStartedAtDesc(List.of(savedProject.getId()));
        return toResponse(savedProject, allSteps, logs, lookup);
    }

    @Transactional
    public ActivityLogResponse logActivity(UUID userId, LogActivityRequest req) {
        RoadmapProject project = projectRepo.findByIdAndUserId(req.projectId(), userId)
                .orElseThrow(() -> new IllegalArgumentException("Roadmap project not found."));

        OffsetDateTime end = req.endedAt() != null ? req.endedAt() : OffsetDateTime.now();
        OffsetDateTime start = req.startedAt() != null ? req.startedAt() : end.minusMinutes(req.durationMinutes());

        String stepTitle = project.getTitle();
        if (req.stepId() != null) {
            RoadmapStep step = stepRepo.findById(req.stepId())
                    .filter(s -> s.getProjectId().equals(project.getId()))
                    .orElse(null);
            if (step != null) {
                stepTitle = step.getDayRange() + " · " + step.getTitle();
            }
        }

        RoadmapActivityLog saved = activityRepo.save(RoadmapActivityLog.builder()
                .projectId(project.getId())
                .stepId(req.stepId())
                .userId(userId)
                .startedAt(start)
                .endedAt(end)
                .durationMinutes(req.durationMinutes())
                .note(req.note() != null ? req.note().trim() : "")
                .build());
        dirtyTracker.markDirty(userId);

        return new ActivityLogResponse(
                saved.getId(),
                saved.getProjectId(),
                saved.getStepId(),
                stepTitle,
                saved.getStartedAt(),
                saved.getEndedAt(),
                saved.getDurationMinutes(),
                saved.getNote()
        );
    }

    @Transactional
    public void deleteProject(UUID userId, UUID projectId) {
        RoadmapProject project = projectRepo.findByIdAndUserId(projectId, userId)
                .orElseThrow(() -> new IllegalArgumentException("Roadmap project not found."));
        projectRepo.delete(project);
        dirtyTracker.markDirty(userId);
    }

    private String normalizeMode(String raw) {
        if (raw != null) {
            String trimmed = raw.trim().toUpperCase(Locale.ROOT);
            if ("PRACTICE".equals(trimmed) || "PRACTICE_DECK".equals(trimmed)) {
                return "PRACTICE";
            }
        }
        return "LINEAR";
    }

    private ProjectResponse toResponse(
            RoadmapProject p,
            List<RoadmapStep> steps,
            List<RoadmapActivityLog> logs,
            Map<UUID, RoadmapStep> stepLookup) {
        Map<UUID, List<RoadmapActivityLog>> logsByStep = logs.stream()
                .filter(l -> l.getStepId() != null)
                .collect(Collectors.groupingBy(RoadmapActivityLog::getStepId));

        List<StepResponse> stepDtos = steps.stream()
                .map(s -> {
                    List<RoadmapActivityLog> stepLogs = logsByStep.getOrDefault(s.getId(), List.of());
                    int target = (s.getTargetMinutes() != null && s.getTargetMinutes() > 0) ? s.getTargetMinutes() : 30;
                    int practiced = stepLogs.stream().mapToInt(RoadmapActivityLog::getDurationMinutes).sum();
                    int sessionCount = stepLogs.size();
                    OffsetDateTime lastPracticedAt = stepLogs.stream()
                            .map(RoadmapActivityLog::getStartedAt)
                            .filter(Objects::nonNull)
                            .max(Comparator.naturalOrder())
                            .orElse(null);
                    String balanceStatus = practiced == 0
                            ? "NEW"
                            : (practiced * 2 >= target * 3
                                ? "OVER_SPENT"
                                : (practiced >= target ? "BALANCED" : "ACTIVE"));

                    return new StepResponse(
                            s.getId(),
                            s.getSprintNum(),
                            s.getSprintLabel(),
                            s.getDayRange(),
                            s.getTitle(),
                            s.getResourceUrl() != null ? s.getResourceUrl() : "",
                            s.getAssignment() != null ? s.getAssignment() : "",
                            Boolean.TRUE.equals(s.getCompleted()),
                            s.getSortOrder(),
                            target,
                            practiced,
                            sessionCount,
                            lastPracticedAt,
                            balanceStatus
                    );
                })
                .toList();

        int exploredSteps = (int) stepDtos.stream().filter(s -> s.practicedMinutes() > 0).count();
        int balancedSteps = (int) stepDtos.stream().filter(s -> "BALANCED".equals(s.balanceStatus())).count();
        int overSpentSteps = (int) stepDtos.stream().filter(s -> "OVER_SPENT".equals(s.balanceStatus())).count();

        int totalMinutes = logs.stream().mapToInt(RoadmapActivityLog::getDurationMinutes).sum();
        List<ActivityLogResponse> logDtos = logs.stream().map(l -> {
            RoadmapStep st = l.getStepId() != null ? stepLookup.get(l.getStepId()) : null;
            String stTitle = st != null ? st.getDayRange() + " · " + st.getTitle() : p.getTitle();
            return new ActivityLogResponse(
                    l.getId(),
                    l.getProjectId(),
                    l.getStepId(),
                    stTitle,
                    l.getStartedAt(),
                    l.getEndedAt(),
                    l.getDurationMinutes(),
                    l.getNote() != null ? l.getNote() : ""
            );
        }).toList();

        return new ProjectResponse(
                p.getId(),
                p.getTitle(),
                p.getStatus(),
                p.getCreatedAt(),
                p.getCompletedAt(),
                totalMinutes,
                stepDtos,
                logDtos,
                normalizeMode(p.getMode()),
                exploredSteps,
                balancedSteps,
                overSpentSteps
        );
    }
}
