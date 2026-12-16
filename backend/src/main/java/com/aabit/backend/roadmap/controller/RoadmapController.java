package com.aabit.backend.roadmap.controller;

import com.aabit.backend.auth.util.SecurityUtils;
import com.aabit.backend.roadmap.dto.RoadmapDtos.*;
import com.aabit.backend.roadmap.service.RoadmapService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/roadmaps")
@RequiredArgsConstructor
public class RoadmapController {

    private final RoadmapService roadmapService;
    private final SecurityUtils securityUtils;

    @GetMapping
    public ResponseEntity<List<ProjectResponse>> list() {
        return ResponseEntity.ok(roadmapService.listProjects(securityUtils.getCurrentUserId()));
    }

    @PostMapping("/import")
    public ResponseEntity<ProjectResponse> importProject(@Valid @RequestBody ImportProjectRequest req) {
        return ResponseEntity.ok(roadmapService.importProject(securityUtils.getCurrentUserId(), req));
    }

    @PostMapping("/{projectId}/activate")
    public ResponseEntity<ProjectResponse> activate(@PathVariable UUID projectId) {
        return ResponseEntity.ok(roadmapService.activateProject(securityUtils.getCurrentUserId(), projectId));
    }

    @PatchMapping("/steps/{stepId}/toggle")
    public ResponseEntity<ProjectResponse> toggleStep(@PathVariable UUID stepId) {
        return ResponseEntity.ok(roadmapService.toggleStep(securityUtils.getCurrentUserId(), stepId));
    }

    @PostMapping("/activity")
    public ResponseEntity<ActivityLogResponse> logActivity(@Valid @RequestBody LogActivityRequest req) {
        return ResponseEntity.ok(roadmapService.logActivity(securityUtils.getCurrentUserId(), req));
    }

    @DeleteMapping("/{projectId}")
    public ResponseEntity<Void> delete(@PathVariable UUID projectId) {
        roadmapService.deleteProject(securityUtils.getCurrentUserId(), projectId);
        return ResponseEntity.noContent().build();
    }
}
