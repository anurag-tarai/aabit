package com.aabit.backend.tasks;

import com.aabit.backend.backup.BackupDirtyTracker;
import com.aabit.backend.tasks.dto.TaskDtos.*;
import com.aabit.backend.tasks.entity.TaskCategory;
import com.aabit.backend.tasks.entity.TaskGateState;
import com.aabit.backend.tasks.entity.TaskItem;
import com.aabit.backend.tasks.entity.TaskItem.Priority;
import com.aabit.backend.tasks.entity.TaskItem.Status;
import com.aabit.backend.tasks.repository.TaskCategoryRepository;
import com.aabit.backend.tasks.repository.TaskGateStateRepository;
import com.aabit.backend.tasks.repository.TaskItemRepository;
import com.aabit.backend.tasks.repository.TaskSubtaskRepository;
import com.aabit.backend.tasks.service.TaskGateService;
import com.aabit.backend.tasks.service.TaskService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class TaskServiceTest {

    @Mock TaskCategoryRepository categoryRepo;
    @Mock TaskItemRepository taskRepo;
    @Mock TaskSubtaskRepository subtaskRepo;
    @Mock TaskGateStateRepository gateStateRepo;
    @Mock BackupDirtyTracker dirtyTracker;

    TaskGateService gateService;
    TaskService taskService;

    @BeforeEach
    void setup() {
        gateService = new TaskGateService(taskRepo, gateStateRepo);
        taskService = new TaskService(categoryRepo, taskRepo, subtaskRepo, gateStateRepo, gateService, dirtyTracker);
    }

    @Test
    void highOverdueLocksAndBlocksMediumStart() {
        UUID userId = UUID.randomUUID();
        UUID catId = UUID.randomUUID();
        OffsetDateTime now = OffsetDateTime.now();

        TaskItem overdueHigh = TaskItem.builder()
                .id(UUID.randomUUID()).userId(userId).categoryId(catId)
                .title("Overdue High").priority(Priority.HIGH)
                .deadline(now.minusHours(2)).estimatedMinutes(30).status(Status.TODO).build();
        TaskItem mediumTask = TaskItem.builder()
                .id(UUID.randomUUID()).userId(userId).categoryId(catId)
                .title("Med Task").priority(Priority.MEDIUM)
                .deadline(now.plusHours(10)).estimatedMinutes(20).status(Status.TODO).build();

        when(taskRepo.findByIdAndUserId(mediumTask.getId(), userId)).thenReturn(Optional.of(mediumTask));
        when(taskRepo.findFirstByUserIdAndStatus(userId, Status.IN_PROGRESS)).thenReturn(Optional.empty());
        when(taskRepo.findByUserIdAndStatusNot(userId, Status.DONE)).thenReturn(List.of(overdueHigh, mediumTask));
        when(gateStateRepo.findById(userId)).thenReturn(Optional.empty());

        IllegalStateException ex = assertThrows(IllegalStateException.class,
                () -> taskService.startTask(userId, mediumTask.getId()));
        assertTrue(ex.getMessage().contains("overdue HIGH"));
    }

    @Test
    void mediumDebtRequiresTwoCompletionsToUnlock() {
        UUID userId = UUID.randomUUID();
        UUID catId = UUID.randomUUID();
        OffsetDateTime future = OffsetDateTime.now().plusDays(2);

        List<TaskItem> eightMediums = new ArrayList<>();
        for (int i = 0; i < 8; i++) {
            eightMediums.add(TaskItem.builder()
                    .id(UUID.randomUUID()).userId(userId).categoryId(catId)
                    .title("M" + i).priority(Priority.MEDIUM)
                    .deadline(future).estimatedMinutes(25).status(Status.TODO).build());
        }

        TaskGateState state = TaskGateState.builder()
                .userId(userId).mediumCleared(false).mediumProgress(0)
                .lowCleared(false).lowProgress(0).build();

        GateStatusResponse g1 = gateService.computeGate(eightMediums, state, OffsetDateTime.now());
        assertTrue(g1.locked());
        assertEquals(GateType.MEDIUM_DEBT, g1.gateType());
        assertEquals(0, g1.completedInGate());

        when(gateStateRepo.findById(userId)).thenReturn(Optional.of(state));
        when(gateStateRepo.save(any())).thenAnswer(inv -> inv.getArgument(0));

        // 1st completion -> 7 left (>5), still locked, progress 1/2
        gateService.onTaskCompleted(userId, Priority.MEDIUM, g1);
        assertFalse(state.getMediumCleared());
        assertEquals(1, state.getMediumProgress());

        // 2nd completion -> 6 left (>5), cleared!
        GateStatusResponse g2 = gateService.computeGate(eightMediums.subList(0, 7), state, OffsetDateTime.now());
        gateService.onTaskCompleted(userId, Priority.MEDIUM, g2);
        assertTrue(state.getMediumCleared());
        assertEquals(0, state.getMediumProgress());
    }

    @Test
    void lowDebtTriggersAboveTenPending() {
        UUID userId = UUID.randomUUID();
        UUID catId = UUID.randomUUID();
        OffsetDateTime future = OffsetDateTime.now().plusDays(5);

        List<TaskItem> elevenLows = new ArrayList<>();
        for (int i = 0; i < 11; i++) {
            elevenLows.add(TaskItem.builder()
                    .id(UUID.randomUUID()).userId(userId).categoryId(catId)
                    .title("L" + i).priority(Priority.LOW)
                    .deadline(future).estimatedMinutes(15).status(Status.TODO).build());
        }

        GateStatusResponse gate = gateService.computeGate(elevenLows, null, OffsetDateTime.now());
        assertTrue(gate.locked());
        assertEquals(GateType.LOW_DEBT, gate.gateType());
        assertEquals(2, gate.requiredCompletions());
    }

    @Test
    void startPauseResumeCompleteLifecycle() {
        UUID userId = UUID.randomUUID();
        UUID catId = UUID.randomUUID();
        UUID taskId = UUID.randomUUID();
        OffsetDateTime now = OffsetDateTime.now();

        TaskCategory cat = TaskCategory.builder().id(catId).userId(userId).name("Eng").color("#4ADE80").build();
        TaskItem task = TaskItem.builder()
                .id(taskId).userId(userId).categoryId(catId)
                .title("Learn Reflection API").priority(Priority.HIGH)
                .deadline(now.plusHours(4)).estimatedMinutes(30).status(Status.TODO)
                .spentSeconds(0L).extraSeconds(0L).isPaused(false).completedLate(false).build();

        when(taskRepo.findByIdAndUserId(taskId, userId)).thenReturn(Optional.of(task));
        when(taskRepo.findFirstByUserIdAndStatus(userId, Status.IN_PROGRESS)).thenReturn(Optional.empty());
        when(taskRepo.findByUserIdAndStatusNot(userId, Status.DONE)).thenReturn(List.of(task));
        when(gateStateRepo.findById(userId)).thenReturn(Optional.empty());
        when(taskRepo.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(categoryRepo.findByIdAndUserId(catId, userId)).thenReturn(Optional.of(cat));

        TaskResponse started = taskService.startTask(userId, taskId);
        assertEquals(Status.IN_PROGRESS, started.status());
        assertNotNull(started.activeSessionStart());

        // Simulate 10s focus elapsed before pause
        task.setActiveSessionStart(OffsetDateTime.now().minusSeconds(10));
        TaskResponse paused = taskService.pauseTask(userId, taskId, new PauseTaskRequest("Break"));
        assertTrue(paused.isPaused());
        assertTrue(paused.spentSeconds() >= 10);
        assertEquals("Break", paused.pauseReason());

        // Simulate 5s pause elapsed before resume
        task.setPauseStartedAt(OffsetDateTime.now().minusSeconds(5));
        TaskResponse resumed = taskService.resumeTask(userId, taskId);
        assertFalse(resumed.isPaused());
        assertTrue(resumed.extraSeconds() >= 5);

        TaskResponse completed = taskService.completeTask(userId, taskId, new CompleteTaskRequest("Done!"));
        assertEquals(Status.DONE, completed.status());
        assertEquals("Done!", completed.note());
        assertFalse(completed.completedLate());
        verify(dirtyTracker, times(4)).markDirty(userId);
    }

    @Test
    void completeRequiresRunningTimerAndDeleteBlockedWhenLocked() {
        UUID userId = UUID.randomUUID();
        UUID catId = UUID.randomUUID();
        UUID taskId = UUID.randomUUID();
        OffsetDateTime past = OffsetDateTime.now().minusHours(2);

        TaskItem overdueHigh = TaskItem.builder()
                .id(taskId).userId(userId).categoryId(catId)
                .title("Overdue High").priority(Priority.HIGH)
                .deadline(past).estimatedMinutes(30).status(Status.TODO)
                .spentSeconds(0L).extraSeconds(0L).isPaused(false).completedLate(false).build();

        when(taskRepo.findByIdAndUserId(taskId, userId)).thenReturn(Optional.of(overdueHigh));

        IllegalStateException completeEx = assertThrows(IllegalStateException.class,
                () -> taskService.completeTask(userId, taskId, new CompleteTaskRequest("")));
        assertTrue(completeEx.getMessage().contains("Start the task timer"));

        when(taskRepo.findByUserIdAndStatusNot(userId, Status.DONE)).thenReturn(List.of(overdueHigh));
        when(gateStateRepo.findById(userId)).thenReturn(Optional.empty());

        IllegalStateException deleteEx = assertThrows(IllegalStateException.class,
                () -> taskService.deleteTask(userId, taskId));
        assertTrue(deleteEx.getMessage().contains("locked"));
    }

    @Test
    void lockedTaskCannotBeSubmittedBeforeEstimatedTimeFinishes() {
        UUID userId = UUID.randomUUID();
        UUID catId = UUID.randomUUID();
        UUID taskId = UUID.randomUUID();
        OffsetDateTime past = OffsetDateTime.now().minusHours(1);

        TaskCategory cat = TaskCategory.builder().id(catId).userId(userId).name("Eng").color("#4ADE80").build();
        TaskItem runningOverdueHigh = TaskItem.builder()
                .id(taskId).userId(userId).categoryId(catId)
                .title("Overdue High").priority(Priority.HIGH)
                .deadline(past).estimatedMinutes(10).status(Status.IN_PROGRESS)
                .activeSessionStart(OffsetDateTime.now().minusSeconds(30))
                .spentSeconds(0L).extraSeconds(0L).isPaused(false).completedLate(false).build();

        when(taskRepo.findByIdAndUserId(taskId, userId)).thenReturn(Optional.of(runningOverdueHigh));
        when(taskRepo.findByUserIdAndStatusNot(userId, Status.DONE)).thenReturn(List.of(runningOverdueHigh));
        when(gateStateRepo.findById(userId)).thenReturn(Optional.empty());

        IllegalStateException earlyEx = assertThrows(IllegalStateException.class,
                () -> taskService.completeTask(userId, taskId, new CompleteTaskRequest("early")));
        assertTrue(earlyEx.getMessage().contains("System is locked: complete the remaining"));

        // Now simulate full 10 minutes (600s) of focus completed
        runningOverdueHigh.setSpentSeconds(600L);
        runningOverdueHigh.setActiveSessionStart(OffsetDateTime.now());
        when(taskRepo.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(categoryRepo.findByIdAndUserId(catId, userId)).thenReturn(Optional.of(cat));

        TaskResponse completed = taskService.completeTask(userId, taskId, new CompleteTaskRequest("done"));
        assertEquals(Status.DONE, completed.status());
    }

    @Test
    void cannotDeleteCategoryWithTasks() {
        UUID userId = UUID.randomUUID();
        UUID catId = UUID.randomUUID();
        TaskCategory cat = TaskCategory.builder().id(catId).userId(userId).name("Eng").color("#4ADE80").build();

        when(categoryRepo.findByIdAndUserId(catId, userId)).thenReturn(Optional.of(cat));
        when(taskRepo.countByCategoryId(catId)).thenReturn(2L);

        IllegalStateException ex = assertThrows(IllegalStateException.class,
                () -> taskService.deleteCategory(userId, catId));
        assertTrue(ex.getMessage().contains("still has tasks"));
    }

    @Test
    void rescheduleAllowedOnlyWhenEnabledAndBeforeDeadlineAndUnlock() {
        UUID userId = UUID.randomUUID();
        UUID catId = UUID.randomUUID();
        UUID taskId = UUID.randomUUID();
        OffsetDateTime future = OffsetDateTime.now().plusHours(6);
        OffsetDateTime newFuture = future.plusHours(4);

        TaskCategory cat = TaskCategory.builder().id(catId).userId(userId).name("Eng").color("#4ADE80").build();
        TaskItem noReschedule = TaskItem.builder()
                .id(taskId).userId(userId).categoryId(catId)
                .title("Fixed").priority(Priority.MEDIUM)
                .deadline(future).estimatedMinutes(30).status(Status.TODO)
                .allowReschedule(false).spentSeconds(0L).extraSeconds(0L).isPaused(false).completedLate(false).build();

        when(taskRepo.findByIdAndUserId(taskId, userId)).thenReturn(Optional.of(noReschedule));
        when(categoryRepo.findByIdAndUserId(catId, userId)).thenReturn(Optional.of(cat));
        when(taskRepo.findByUserIdAndStatusNot(userId, Status.DONE)).thenReturn(List.of(noReschedule));
        when(gateStateRepo.findById(userId)).thenReturn(Optional.empty());

        IllegalStateException disabledEx = assertThrows(IllegalStateException.class,
                () -> taskService.updateTask(userId, taskId,
                        new UpdateTaskRequest(catId, "Fixed", Priority.MEDIUM, newFuture, 30)));
        assertTrue(disabledEx.getMessage().contains("Rescheduling is disabled"));

        // Enable allowReschedule -> succeeds while unlocked and before deadline
        noReschedule.setAllowReschedule(true);
        when(taskRepo.save(any())).thenAnswer(inv -> inv.getArgument(0));
        TaskResponse updated = taskService.updateTask(userId, taskId,
                new UpdateTaskRequest(catId, "Fixed", Priority.MEDIUM, newFuture, 30));
        assertEquals(newFuture, updated.deadline());

        // Past deadline -> rejected
        noReschedule.setDeadline(OffsetDateTime.now().minusMinutes(10));
        IllegalStateException pastEx = assertThrows(IllegalStateException.class,
                () -> taskService.updateTask(userId, taskId,
                        new UpdateTaskRequest(catId, "Fixed", Priority.MEDIUM, newFuture, 30)));
        assertTrue(pastEx.getMessage().contains("Cannot reschedule"));
    }
}
