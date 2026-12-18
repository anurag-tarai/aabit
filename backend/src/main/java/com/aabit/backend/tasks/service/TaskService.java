package com.aabit.backend.tasks.service;

import com.aabit.backend.backup.BackupDirtyTracker;
import com.aabit.backend.exception.ResourceNotFoundException;
import com.aabit.backend.tasks.dto.TaskDtos.*;
import com.aabit.backend.tasks.entity.TaskCategory;
import com.aabit.backend.tasks.entity.TaskGateState;
import com.aabit.backend.tasks.entity.TaskItem;
import com.aabit.backend.tasks.entity.TaskItem.Priority;
import com.aabit.backend.tasks.entity.TaskItem.Status;
import com.aabit.backend.tasks.entity.TaskSubtask;
import com.aabit.backend.tasks.repository.TaskCategoryRepository;
import com.aabit.backend.tasks.repository.TaskGateStateRepository;
import com.aabit.backend.tasks.repository.TaskItemRepository;
import com.aabit.backend.tasks.repository.TaskSubtaskRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.*;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class TaskService {

    private final TaskCategoryRepository categoryRepo;
    private final TaskItemRepository taskRepo;
    private final TaskSubtaskRepository subtaskRepo;
    private final TaskGateStateRepository gateStateRepo;
    private final TaskGateService gateService;
    private final BackupDirtyTracker dirtyTracker;

    @Transactional(readOnly = true)
    public TasksDashboardResponse getDashboard(UUID userId) {
        OffsetDateTime now = OffsetDateTime.now();
        List<TaskCategory> cats = categoryRepo.findByUserIdOrderByCreatedAtAsc(userId);
        List<TaskItem> allTasks = taskRepo.findByUserIdOrderByDeadlineAsc(userId);
        TaskGateState gateState = gateStateRepo.findById(userId).orElse(null);

        List<TaskItem> pending = allTasks.stream()
                .filter(t -> t.getStatus() != Status.DONE)
                .toList();
        GateStatusResponse gate = gateService.computeGate(pending, gateState, now);

        Map<UUID, TaskCategory> catMap = cats.stream()
                .collect(Collectors.toMap(TaskCategory::getId, c -> c));

        Map<UUID, long[]> catCounts = new HashMap<>();
        for (TaskItem t : allTasks) {
            long[] arr = catCounts.computeIfAbsent(t.getCategoryId(), k -> new long[2]);
            arr[0]++;
            if (t.getStatus() == Status.DONE) arr[1]++;
        }

        List<CategoryResponse> catResponses = cats.stream()
                .map(c -> {
                    long[] cnt = catCounts.getOrDefault(c.getId(), new long[]{0L, 0L});
                    return new CategoryResponse(c.getId(), c.getName(), c.getColor(), cnt[0], cnt[1]);
                })
                .toList();

        List<UUID> taskIds = allTasks.stream().map(TaskItem::getId).toList();
        Map<UUID, List<SubtaskResponse>> subtaskMap = taskIds.isEmpty()
                ? Map.of()
                : subtaskRepo.findByTaskIdInOrderBySortOrderAscCreatedAtAsc(taskIds).stream()
                        .collect(Collectors.groupingBy(
                                TaskSubtask::getTaskId,
                                Collectors.mapping(this::toSubtaskResponse, Collectors.toList())
                        ));

        List<TaskResponse> taskResponses = allTasks.stream()
                .sorted(Comparator
                        .comparing((TaskItem t) -> t.getStatus() == Status.DONE)
                        .thenComparing((TaskItem t) -> !(t.getStatus() != Status.DONE && t.getDeadline().isBefore(now)))
                        .thenComparing(t -> priorityRank(t.getPriority()))
                        .thenComparing(TaskItem::getDeadline))
                .map(t -> toTaskResponse(t, catMap.get(t.getCategoryId()), gate, now, subtaskMap.getOrDefault(t.getId(), List.of())))
                .toList();

        return new TasksDashboardResponse(catResponses, taskResponses, gate, now);
    }

    @Transactional
    public CategoryResponse createCategory(UUID userId, CreateCategoryRequest req) {
        String name = req.name().trim();
        if (categoryRepo.existsByUserIdAndNameIgnoreCase(userId, name)) {
            throw new IllegalArgumentException("Category '" + name + "' already exists.");
        }
        String color = (req.color() != null && !req.color().isBlank()) ? req.color().trim() : "#4ADE80";
        TaskCategory saved = categoryRepo.save(TaskCategory.builder()
                .userId(userId)
                .name(name)
                .color(color)
                .build());
        dirtyTracker.markDirty(userId);
        return new CategoryResponse(saved.getId(), saved.getName(), saved.getColor(), 0, 0);
    }

    @Transactional
    public void deleteCategory(UUID userId, UUID categoryId) {
        TaskCategory cat = categoryRepo.findByIdAndUserId(categoryId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Category not found."));
        if (taskRepo.countByCategoryId(categoryId) > 0) {
            throw new IllegalStateException("Cannot delete category while it still has tasks. Delete or move its tasks first.");
        }
        if (gateService.evaluateGate(userId).locked()) {
            throw new IllegalStateException("System is locked. Clear the active gate by completing tasks before deleting categories.");
        }
        categoryRepo.delete(cat);
        dirtyTracker.markDirty(userId);
    }

    @Transactional
    public TaskResponse createTask(UUID userId, CreateTaskRequest req) {
        TaskCategory cat = categoryRepo.findByIdAndUserId(req.categoryId(), userId)
                .orElseThrow(() -> new ResourceNotFoundException("Category not found."));
        TaskItem saved = taskRepo.save(TaskItem.builder()
                .userId(userId)
                .categoryId(cat.getId())
                .title(req.title().trim())
                .priority(req.priority())
                .deadline(req.deadline())
                .estimatedMinutes(req.estimatedMinutes())
                .allowReschedule(Boolean.TRUE.equals(req.allowReschedule()))
                .status(Status.TODO)
                .build());

        gateService.onTaskCreated(userId, saved.getPriority());
        dirtyTracker.markDirty(userId);

        OffsetDateTime now = OffsetDateTime.now();
        GateStatusResponse gate = gateService.evaluateGate(userId);
        return toTaskResponse(saved, cat, gate, now);
    }

    @Transactional
    public TaskResponse startTask(UUID userId, UUID taskId) {
        OffsetDateTime now = OffsetDateTime.now();
        TaskItem task = getTask(userId, taskId);
        if (task.getStatus() == Status.DONE) {
            throw new IllegalStateException("Task is already completed.");
        }

        Optional<TaskItem> runningOpt = taskRepo.findFirstByUserIdAndStatus(userId, Status.IN_PROGRESS);
        if (runningOpt.isPresent() && !runningOpt.get().getId().equals(taskId)) {
            throw new IllegalStateException("Finish or park the currently running task first.");
        }

        GateStatusResponse gate = gateService.evaluateGate(userId);
        if (!gateService.isTaskAllowedUnderGate(task, gate, now)) {
            throw new IllegalStateException(gate.message());
        }

        if (task.getStatus() == Status.TODO) {
            task.setStatus(Status.IN_PROGRESS);
            task.setActiveSessionStart(now);
            task.setIsPaused(false);
            task.setPauseStartedAt(null);
            task.setPauseReason(null);
            task = taskRepo.save(task);
            dirtyTracker.markDirty(userId);
        }

        TaskCategory cat = categoryRepo.findByIdAndUserId(task.getCategoryId(), userId).orElse(null);
        return toTaskResponse(task, cat, gate, now);
    }

    @Transactional
    public TaskResponse pauseTask(UUID userId, UUID taskId, PauseTaskRequest req) {
        OffsetDateTime now = OffsetDateTime.now();
        TaskItem task = getTask(userId, taskId);
        if (task.getStatus() != Status.IN_PROGRESS) {
            throw new IllegalStateException("Task is not running.");
        }
        if (Boolean.TRUE.equals(task.getIsPaused())) {
            throw new IllegalStateException("Task is already paused.");
        }
        flushFocusElapsed(task, now);
        task.setIsPaused(true);
        task.setPauseStartedAt(now);
        task.setPauseReason(req != null && req.reason() != null ? req.reason().trim() : null);
        TaskItem saved = taskRepo.save(task);
        dirtyTracker.markDirty(userId);

        TaskCategory cat = categoryRepo.findByIdAndUserId(saved.getCategoryId(), userId).orElse(null);
        return toTaskResponse(saved, cat, gateService.evaluateGate(userId), now);
    }

    @Transactional
    public TaskResponse resumeTask(UUID userId, UUID taskId) {
        OffsetDateTime now = OffsetDateTime.now();
        TaskItem task = getTask(userId, taskId);
        if (task.getStatus() != Status.IN_PROGRESS || !Boolean.TRUE.equals(task.getIsPaused())) {
            throw new IllegalStateException("Task is not paused.");
        }
        flushPauseElapsed(task, now);
        task.setIsPaused(false);
        task.setActiveSessionStart(now);
        TaskItem saved = taskRepo.save(task);
        dirtyTracker.markDirty(userId);

        TaskCategory cat = categoryRepo.findByIdAndUserId(saved.getCategoryId(), userId).orElse(null);
        return toTaskResponse(saved, cat, gateService.evaluateGate(userId), now);
    }

    @Transactional
    public TaskResponse parkTask(UUID userId, UUID taskId) {
        OffsetDateTime now = OffsetDateTime.now();
        TaskItem task = getTask(userId, taskId);
        if (task.getStatus() != Status.IN_PROGRESS) {
            throw new IllegalStateException("Only a running task can be parked.");
        }
        flushAnyActiveElapsed(task, now);
        task.setStatus(Status.TODO);
        task.setIsPaused(false);
        task.setPauseReason(null);
        TaskItem saved = taskRepo.save(task);
        dirtyTracker.markDirty(userId);

        TaskCategory cat = categoryRepo.findByIdAndUserId(saved.getCategoryId(), userId).orElse(null);
        return toTaskResponse(saved, cat, gateService.evaluateGate(userId), now);
    }

    @Transactional
    public TaskResponse completeTask(UUID userId, UUID taskId, CompleteTaskRequest req) {
        OffsetDateTime now = OffsetDateTime.now();
        TaskItem task = getTask(userId, taskId);
        if (task.getStatus() == Status.DONE) {
            throw new IllegalStateException("Task is already completed.");
        }
        if (task.getStatus() != Status.IN_PROGRESS) {
            throw new IllegalStateException("Start the task timer before submitting completion.");
        }

        GateStatusResponse gateBefore = gateService.evaluateGate(userId);
        if (!gateService.isTaskAllowedUnderGate(task, gateBefore, now)) {
            throw new IllegalStateException(gateBefore.message());
        }

        flushAnyActiveElapsed(task, now);
        long requiredSeconds = task.getEstimatedMinutes() * 60L;
        long actualFocus = task.getSpentSeconds() != null ? task.getSpentSeconds() : 0L;
        if (gateBefore.locked() && actualFocus < requiredSeconds) {
            long remaining = requiredSeconds - actualFocus;
            throw new IllegalStateException(
                    "System is locked: complete the remaining " + remaining + "s of focus time before submitting."
            );
        }

        task.setStatus(Status.DONE);
        task.setIsPaused(false);
        task.setCompletedAt(now);
        task.setCompletedLate(now.isAfter(task.getDeadline()));
        if (req != null && req.note() != null) {
            task.setNote(req.note().trim());
        }
        TaskItem saved = taskRepo.save(task);

        gateService.onTaskCompleted(userId, saved.getPriority(), gateBefore);
        dirtyTracker.markDirty(userId);

        TaskCategory cat = categoryRepo.findByIdAndUserId(saved.getCategoryId(), userId).orElse(null);
        GateStatusResponse gateAfter = gateService.evaluateGate(userId);
        return toTaskResponse(saved, cat, gateAfter, now);
    }

    @Transactional
    public void deleteTask(UUID userId, UUID taskId) {
        TaskItem task = getTask(userId, taskId);
        if (task.getStatus() == Status.IN_PROGRESS) {
            throw new IllegalStateException("Park or complete the running task before deleting.");
        }
        if (task.getStatus() != Status.DONE && gateService.evaluateGate(userId).locked()) {
            throw new IllegalStateException("System is locked. Complete the required tasks using the timer instead of deleting.");
        }
        Priority p = task.getPriority();
        boolean wasPending = task.getStatus() != Status.DONE;
        taskRepo.delete(task);
        if (wasPending) {
            gateService.onTaskDeleted(userId, p);
        }
        dirtyTracker.markDirty(userId);
    }

    @Transactional
    public TaskResponse updateTask(UUID userId, UUID taskId, UpdateTaskRequest req) {
        OffsetDateTime now = OffsetDateTime.now();
        TaskItem task = getTask(userId, taskId);
        if (task.getStatus() == Status.DONE) {
            throw new IllegalStateException("Completed tasks cannot be edited.");
        }
        TaskCategory cat = categoryRepo.findByIdAndUserId(req.categoryId(), userId)
                .orElseThrow(() -> new ResourceNotFoundException("Category not found."));

        GateStatusResponse gate = gateService.evaluateGate(userId);
        boolean deadlineChanged = Duration.between(task.getDeadline(), req.deadline()).abs().toSeconds() > 59;
        if (deadlineChanged) {
            if (!Boolean.TRUE.equals(task.getAllowReschedule())) {
                throw new IllegalStateException("Rescheduling is disabled for this task.");
            }
            if (gate.locked() || task.getDeadline().isBefore(now)) {
                throw new IllegalStateException("Cannot reschedule after deadline or while system is locked.");
            }
        }
        if (gate.locked()) {
            boolean isOverdueHigh = task.getPriority() == Priority.HIGH && task.getDeadline().isBefore(now);
            if (isOverdueHigh && req.priority() != Priority.HIGH) {
                throw new IllegalStateException("Cannot downgrade priority of an overdue HIGH task while locked.");
            }
            if ((gate.gateType() == GateType.MEDIUM_DEBT && task.getPriority() == Priority.MEDIUM && req.priority() != Priority.MEDIUM)
                    || (gate.gateType() == GateType.LOW_DEBT && task.getPriority() == Priority.LOW && req.priority() != Priority.LOW)) {
                throw new IllegalStateException("Cannot change priority of a gated task while debt gate is active.");
            }
        }

        Priority oldPriority = task.getPriority();
        task.setCategoryId(cat.getId());
        task.setTitle(req.title().trim());
        task.setPriority(req.priority());
        if (deadlineChanged) {
            task.setDeadline(req.deadline());
        }
        task.setEstimatedMinutes(req.estimatedMinutes());
        TaskItem saved = taskRepo.save(task);

        if (oldPriority != saved.getPriority()) {
            gateService.onTaskCreated(userId, saved.getPriority());
        }
        dirtyTracker.markDirty(userId);

        GateStatusResponse gateAfter = gateService.evaluateGate(userId);
        return toTaskResponse(saved, cat, gateAfter, now);
    }

    @Transactional
    public TaskResponse addSubtask(UUID userId, UUID taskId, CreateSubtaskRequest req) {
        OffsetDateTime now = OffsetDateTime.now();
        TaskItem task = getTask(userId, taskId);
        if (task.getStatus() == Status.DONE) {
            throw new IllegalStateException("Cannot add subtasks to a completed task.");
        }
        List<TaskSubtask> existing = subtaskRepo.findByTaskIdOrderBySortOrderAscCreatedAtAsc(taskId);
        subtaskRepo.save(TaskSubtask.builder()
                .taskId(taskId)
                .title(req.title().trim())
                .done(false)
                .sortOrder(existing.size())
                .build());
        dirtyTracker.markDirty(userId);
        TaskCategory cat = categoryRepo.findByIdAndUserId(task.getCategoryId(), userId).orElse(null);
        return toTaskResponse(task, cat, gateService.evaluateGate(userId), now);
    }

    @Transactional
    public TaskResponse toggleSubtask(UUID userId, UUID subtaskId) {
        OffsetDateTime now = OffsetDateTime.now();
        TaskSubtask sub = subtaskRepo.findById(subtaskId)
                .orElseThrow(() -> new ResourceNotFoundException("Subtask not found."));
        TaskItem task = getTask(userId, sub.getTaskId());
        sub.setDone(!Boolean.TRUE.equals(sub.getDone()));
        subtaskRepo.save(sub);
        dirtyTracker.markDirty(userId);
        TaskCategory cat = categoryRepo.findByIdAndUserId(task.getCategoryId(), userId).orElse(null);
        return toTaskResponse(task, cat, gateService.evaluateGate(userId), now);
    }

    @Transactional
    public TaskResponse deleteSubtask(UUID userId, UUID subtaskId) {
        OffsetDateTime now = OffsetDateTime.now();
        TaskSubtask sub = subtaskRepo.findById(subtaskId)
                .orElseThrow(() -> new ResourceNotFoundException("Subtask not found."));
        TaskItem task = getTask(userId, sub.getTaskId());
        subtaskRepo.delete(sub);
        dirtyTracker.markDirty(userId);
        TaskCategory cat = categoryRepo.findByIdAndUserId(task.getCategoryId(), userId).orElse(null);
        return toTaskResponse(task, cat, gateService.evaluateGate(userId), now);
    }

    private TaskItem getTask(UUID userId, UUID taskId) {
        return taskRepo.findByIdAndUserId(taskId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Task not found."));
    }

    private void flushFocusElapsed(TaskItem task, OffsetDateTime now) {
        if (task.getActiveSessionStart() != null) {
            long sec = Math.max(0, Duration.between(task.getActiveSessionStart(), now).getSeconds());
            task.setSpentSeconds((task.getSpentSeconds() != null ? task.getSpentSeconds() : 0L) + sec);
            task.setActiveSessionStart(null);
        }
    }

    private void flushPauseElapsed(TaskItem task, OffsetDateTime now) {
        if (task.getPauseStartedAt() != null) {
            long sec = Math.max(0, Duration.between(task.getPauseStartedAt(), now).getSeconds());
            task.setExtraSeconds((task.getExtraSeconds() != null ? task.getExtraSeconds() : 0L) + sec);
            task.setPauseStartedAt(null);
        }
    }

    private void flushAnyActiveElapsed(TaskItem task, OffsetDateTime now) {
        flushFocusElapsed(task, now);
        flushPauseElapsed(task, now);
    }

    private int priorityRank(Priority p) {
        return switch (p) {
            case HIGH -> 0;
            case MEDIUM -> 1;
            case LOW -> 2;
        };
    }

    private TaskResponse toTaskResponse(TaskItem t, TaskCategory cat, GateStatusResponse gate, OffsetDateTime now) {
        List<SubtaskResponse> subs = subtaskRepo.findByTaskIdOrderBySortOrderAscCreatedAtAsc(t.getId()).stream()
                .map(this::toSubtaskResponse)
                .toList();
        return toTaskResponse(t, cat, gate, now, subs);
    }

    private TaskResponse toTaskResponse(
            TaskItem t,
            TaskCategory cat,
            GateStatusResponse gate,
            OffsetDateTime now,
            List<SubtaskResponse> subtasks) {
        boolean overdue = t.getStatus() != Status.DONE && t.getDeadline().isBefore(now);
        boolean allowed = gateService.isTaskAllowedUnderGate(t, gate, now);
        return new TaskResponse(
                t.getId(),
                t.getCategoryId(),
                cat != null ? cat.getName() : "Uncategorized",
                cat != null ? cat.getColor() : "#8B92A0",
                t.getTitle(),
                t.getPriority(),
                t.getDeadline(),
                t.getEstimatedMinutes(),
                t.getStatus(),
                t.getSpentSeconds() != null ? t.getSpentSeconds() : 0L,
                t.getExtraSeconds() != null ? t.getExtraSeconds() : 0L,
                t.getActiveSessionStart(),
                Boolean.TRUE.equals(t.getIsPaused()),
                t.getPauseStartedAt(),
                t.getPauseReason(),
                t.getNote() != null ? t.getNote() : "",
                t.getCompletedAt(),
                Boolean.TRUE.equals(t.getCompletedLate()),
                t.getCreatedAt(),
                overdue,
                allowed,
                Boolean.TRUE.equals(t.getAllowReschedule()),
                subtasks
        );
    }

    private SubtaskResponse toSubtaskResponse(TaskSubtask s) {
        return new SubtaskResponse(
                s.getId(),
                s.getTitle(),
                Boolean.TRUE.equals(s.getDone()),
                s.getSortOrder() != null ? s.getSortOrder() : 0
        );
    }
}
