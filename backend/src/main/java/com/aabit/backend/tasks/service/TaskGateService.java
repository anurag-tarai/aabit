package com.aabit.backend.tasks.service;

import com.aabit.backend.tasks.dto.TaskDtos.GateStatusResponse;
import com.aabit.backend.tasks.dto.TaskDtos.GateType;
import com.aabit.backend.tasks.entity.TaskGateState;
import com.aabit.backend.tasks.entity.TaskItem;
import com.aabit.backend.tasks.entity.TaskItem.Priority;
import com.aabit.backend.tasks.entity.TaskItem.Status;
import com.aabit.backend.tasks.repository.TaskGateStateRepository;
import com.aabit.backend.tasks.repository.TaskItemRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class TaskGateService {

    public static final int MEDIUM_THRESHOLD = 5;
    public static final int LOW_THRESHOLD = 10;
    public static final int DEBT_COMPLETIONS_REQUIRED = 2;

    private final TaskItemRepository taskRepo;
    private final TaskGateStateRepository gateStateRepo;

    @Transactional(readOnly = true)
    public GateStatusResponse evaluateGate(UUID userId) {
        List<TaskItem> pending = taskRepo.findByUserIdAndStatusNot(userId, Status.DONE);
        TaskGateState state = gateStateRepo.findById(userId).orElse(null);
        return computeGate(pending, state, OffsetDateTime.now());
    }

    public GateStatusResponse computeGate(List<TaskItem> pendingTasks, TaskGateState state, OffsetDateTime now) {
        int overdueHigh = 0;
        int openHigh = 0;
        int pendingMedium = 0;
        int pendingLow = 0;

        for (TaskItem t : pendingTasks) {
            if (t.getPriority() == Priority.HIGH) {
                openHigh++;
                if (t.getDeadline().isBefore(now)) {
                    overdueHigh++;
                }
            } else if (t.getPriority() == Priority.MEDIUM) {
                pendingMedium++;
            } else if (t.getPriority() == Priority.LOW) {
                pendingLow++;
            }
        }

        if (overdueHigh > 0) {
            return new GateStatusResponse(
                    true,
                    GateType.HIGH_OVERDUE,
                    overdueHigh,
                    openHigh,
                    pendingMedium,
                    MEDIUM_THRESHOLD,
                    pendingLow,
                    LOW_THRESHOLD,
                    overdueHigh,
                    0,
                    "Aabit locked: finish " + overdueHigh + " overdue HIGH priority task(s) to unlock."
            );
        }

        boolean medCleared = state != null && Boolean.TRUE.equals(state.getMediumCleared());
        int medProgress = state != null && state.getMediumProgress() != null ? state.getMediumProgress() : 0;
        if (pendingMedium > MEDIUM_THRESHOLD && !medCleared) {
            return new GateStatusResponse(
                    true,
                    GateType.MEDIUM_DEBT,
                    0,
                    openHigh,
                    pendingMedium,
                    MEDIUM_THRESHOLD,
                    pendingLow,
                    LOW_THRESHOLD,
                    DEBT_COMPLETIONS_REQUIRED,
                    medProgress,
                    "Medium debt: " + pendingMedium + " pending (limit " + MEDIUM_THRESHOLD + "). Complete "
                            + (DEBT_COMPLETIONS_REQUIRED - medProgress) + " medium task(s) to unlock."
            );
        }

        boolean lowCleared = state != null && Boolean.TRUE.equals(state.getLowCleared());
        int lowProgress = state != null && state.getLowProgress() != null ? state.getLowProgress() : 0;
        if (pendingLow > LOW_THRESHOLD && !lowCleared) {
            return new GateStatusResponse(
                    true,
                    GateType.LOW_DEBT,
                    0,
                    openHigh,
                    pendingMedium,
                    MEDIUM_THRESHOLD,
                    pendingLow,
                    LOW_THRESHOLD,
                    DEBT_COMPLETIONS_REQUIRED,
                    lowProgress,
                    "Low debt: " + pendingLow + " pending (limit " + LOW_THRESHOLD + "). Complete "
                            + (DEBT_COMPLETIONS_REQUIRED - lowProgress) + " low task(s) to unlock."
            );
        }

        return new GateStatusResponse(
                false,
                GateType.NONE,
                0,
                openHigh,
                pendingMedium,
                MEDIUM_THRESHOLD,
                pendingLow,
                LOW_THRESHOLD,
                0,
                0,
                "All clear."
        );
    }

    public boolean isTaskAllowedUnderGate(TaskItem task, GateStatusResponse gate, OffsetDateTime now) {
        if (task.getStatus() == Status.DONE) return false;
        if (!gate.locked()) return true;
        return switch (gate.gateType()) {
            case HIGH_OVERDUE -> task.getPriority() == Priority.HIGH && task.getDeadline().isBefore(now);
            case MEDIUM_DEBT -> task.getPriority() == Priority.MEDIUM;
            case LOW_DEBT -> task.getPriority() == Priority.LOW;
            case NONE -> true;
        };
    }

    @Transactional
    public void onTaskCreated(UUID userId, Priority priority) {
        if (priority == Priority.HIGH) return;
        TaskGateState state = getOrCreateState(userId);
        List<TaskItem> pending = taskRepo.findByUserIdAndStatusNot(userId, Status.DONE);
        if (priority == Priority.MEDIUM) {
            long count = pending.stream().filter(t -> t.getPriority() == Priority.MEDIUM).count();
            if (count > MEDIUM_THRESHOLD && Boolean.TRUE.equals(state.getMediumCleared())) {
                state.setMediumCleared(false);
                state.setMediumProgress(0);
                gateStateRepo.save(state);
            }
        } else if (priority == Priority.LOW) {
            long count = pending.stream().filter(t -> t.getPriority() == Priority.LOW).count();
            if (count > LOW_THRESHOLD && Boolean.TRUE.equals(state.getLowCleared())) {
                state.setLowCleared(false);
                state.setLowProgress(0);
                gateStateRepo.save(state);
            }
        }
    }

    @Transactional
    public void onTaskCompleted(UUID userId, Priority completedPriority, GateStatusResponse gateBeforeComplete) {
        if (!gateBeforeComplete.locked()) return;
        if (gateBeforeComplete.gateType() == GateType.MEDIUM_DEBT && completedPriority == Priority.MEDIUM) {
            TaskGateState state = getOrCreateState(userId);
            int next = (state.getMediumProgress() != null ? state.getMediumProgress() : 0) + 1;
            if (next >= DEBT_COMPLETIONS_REQUIRED) {
                state.setMediumCleared(true);
                state.setMediumProgress(0);
            } else {
                state.setMediumProgress(next);
            }
            gateStateRepo.save(state);
        } else if (gateBeforeComplete.gateType() == GateType.LOW_DEBT && completedPriority == Priority.LOW) {
            TaskGateState state = getOrCreateState(userId);
            int next = (state.getLowProgress() != null ? state.getLowProgress() : 0) + 1;
            if (next >= DEBT_COMPLETIONS_REQUIRED) {
                state.setLowCleared(true);
                state.setLowProgress(0);
            } else {
                state.setLowProgress(next);
            }
            gateStateRepo.save(state);
        }
    }

    @Transactional
    public void onTaskDeleted(UUID userId, Priority deletedPriority) {
        if (deletedPriority == Priority.HIGH) return;
        TaskGateState state = gateStateRepo.findById(userId).orElse(null);
        if (state == null) return;
        List<TaskItem> pending = taskRepo.findByUserIdAndStatusNot(userId, Status.DONE);
        if (deletedPriority == Priority.MEDIUM) {
            long count = pending.stream().filter(t -> t.getPriority() == Priority.MEDIUM).count();
            if (count <= MEDIUM_THRESHOLD) {
                state.setMediumCleared(false);
                state.setMediumProgress(0);
                gateStateRepo.save(state);
            }
        } else if (deletedPriority == Priority.LOW) {
            long count = pending.stream().filter(t -> t.getPriority() == Priority.LOW).count();
            if (count <= LOW_THRESHOLD) {
                state.setLowCleared(false);
                state.setLowProgress(0);
                gateStateRepo.save(state);
            }
        }
    }

    private TaskGateState getOrCreateState(UUID userId) {
        return gateStateRepo.findById(userId).orElseGet(() -> gateStateRepo.save(
                TaskGateState.builder()
                        .userId(userId)
                        .mediumCleared(false)
                        .mediumProgress(0)
                        .lowCleared(false)
                        .lowProgress(0)
                        .build()
        ));
    }
}
