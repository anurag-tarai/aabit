package com.aabit.backend.tasks.controller;

import com.aabit.backend.auth.util.SecurityUtils;
import com.aabit.backend.tasks.dto.TaskDtos.*;
import com.aabit.backend.tasks.service.TaskGateService;
import com.aabit.backend.tasks.service.TaskService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

@RestController
@RequestMapping("/api/v1/tasks")
@RequiredArgsConstructor
public class TaskController {

    private final TaskService taskService;
    private final TaskGateService gateService;
    private final SecurityUtils securityUtils;

    @GetMapping
    public ResponseEntity<TasksDashboardResponse> getDashboard() {
        return ResponseEntity.ok(taskService.getDashboard(securityUtils.getCurrentUserId()));
    }

    @GetMapping("/gate")
    public ResponseEntity<GateStatusResponse> getGateStatus() {
        return ResponseEntity.ok(gateService.evaluateGate(securityUtils.getCurrentUserId()));
    }

    @PostMapping("/categories")
    public ResponseEntity<CategoryResponse> createCategory(@Valid @RequestBody CreateCategoryRequest req) {
        return ResponseEntity.ok(taskService.createCategory(securityUtils.getCurrentUserId(), req));
    }

    @DeleteMapping("/categories/{categoryId}")
    public ResponseEntity<Void> deleteCategory(@PathVariable UUID categoryId) {
        taskService.deleteCategory(securityUtils.getCurrentUserId(), categoryId);
        return ResponseEntity.noContent().build();
    }

    @PostMapping
    public ResponseEntity<TaskResponse> createTask(@Valid @RequestBody CreateTaskRequest req) {
        return ResponseEntity.ok(taskService.createTask(securityUtils.getCurrentUserId(), req));
    }

    @PostMapping("/{taskId}/start")
    public ResponseEntity<TaskResponse> startTask(@PathVariable UUID taskId) {
        return ResponseEntity.ok(taskService.startTask(securityUtils.getCurrentUserId(), taskId));
    }

    @PostMapping("/{taskId}/pause")
    public ResponseEntity<TaskResponse> pauseTask(
            @PathVariable UUID taskId,
            @RequestBody(required = false) PauseTaskRequest req) {
        return ResponseEntity.ok(taskService.pauseTask(securityUtils.getCurrentUserId(), taskId, req));
    }

    @PostMapping("/{taskId}/resume")
    public ResponseEntity<TaskResponse> resumeTask(@PathVariable UUID taskId) {
        return ResponseEntity.ok(taskService.resumeTask(securityUtils.getCurrentUserId(), taskId));
    }

    @PostMapping("/{taskId}/park")
    public ResponseEntity<TaskResponse> parkTask(@PathVariable UUID taskId) {
        return ResponseEntity.ok(taskService.parkTask(securityUtils.getCurrentUserId(), taskId));
    }

    @PostMapping("/{taskId}/complete")
    public ResponseEntity<TaskResponse> completeTask(
            @PathVariable UUID taskId,
            @RequestBody(required = false) CompleteTaskRequest req) {
        return ResponseEntity.ok(taskService.completeTask(securityUtils.getCurrentUserId(), taskId, req));
    }

    @DeleteMapping("/{taskId}")
    public ResponseEntity<Void> deleteTask(@PathVariable UUID taskId) {
        taskService.deleteTask(securityUtils.getCurrentUserId(), taskId);
        return ResponseEntity.noContent().build();
    }

    @PutMapping("/{taskId}")
    public ResponseEntity<TaskResponse> updateTask(
            @PathVariable UUID taskId,
            @Valid @RequestBody UpdateTaskRequest req) {
        return ResponseEntity.ok(taskService.updateTask(securityUtils.getCurrentUserId(), taskId, req));
    }

    @PostMapping("/{taskId}/subtasks")
    public ResponseEntity<TaskResponse> addSubtask(
            @PathVariable UUID taskId,
            @Valid @RequestBody CreateSubtaskRequest req) {
        return ResponseEntity.ok(taskService.addSubtask(securityUtils.getCurrentUserId(), taskId, req));
    }

    @PatchMapping("/subtasks/{subtaskId}/toggle")
    public ResponseEntity<TaskResponse> toggleSubtask(@PathVariable UUID subtaskId) {
        return ResponseEntity.ok(taskService.toggleSubtask(securityUtils.getCurrentUserId(), subtaskId));
    }

    @DeleteMapping("/subtasks/{subtaskId}")
    public ResponseEntity<TaskResponse> deleteSubtask(@PathVariable UUID subtaskId) {
        return ResponseEntity.ok(taskService.deleteSubtask(securityUtils.getCurrentUserId(), subtaskId));
    }
}
