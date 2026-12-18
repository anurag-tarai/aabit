package com.aabit.backend.tracker.controller;

import com.aabit.backend.auth.util.SecurityUtils;
import com.aabit.backend.tracker.dto.TrackerDtos.*;
import com.aabit.backend.tracker.service.TrackerService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/tracker")
@RequiredArgsConstructor
public class TrackerController {

    private final TrackerService trackerService;
    private final SecurityUtils securityUtils;

    @GetMapping("/week")
    public ResponseEntity<WeekViewResponse> getWeekView(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
            @RequestParam(required = false) UUID templateId) {
        return ResponseEntity.ok(trackerService.getWeekView(securityUtils.getCurrentUserId(), date, templateId));
    }

    @PostMapping("/fresh")
    public ResponseEntity<TemplateSummary> createFresh(@Valid @RequestBody CreateTrackerRequest req) {
        return ResponseEntity.ok(trackerService.createFreshTracker(securityUtils.getCurrentUserId(), req));
    }

    @PostMapping("/fork")
    public ResponseEntity<TemplateSummary> forkActive(@Valid @RequestBody CreateTrackerRequest req) {
        return ResponseEntity.ok(trackerService.forkActiveTracker(securityUtils.getCurrentUserId(), req));
    }

    @PutMapping("/toggle")
    public ResponseEntity<Map<String, Boolean>> toggle(@Valid @RequestBody ToggleHabitRequest req) {
        boolean completed = trackerService.toggleHabit(securityUtils.getCurrentUserId(), req);
        return ResponseEntity.ok(Map.of("completed", completed));
    }

    @GetMapping("/no-excuse-status")
    public ResponseEntity<NoExcuseStatusResponse> getNoExcuseStatus() {
        return ResponseEntity.ok(trackerService.getNoExcuseStatus(securityUtils.getCurrentUserId()));
    }

    @PatchMapping("/habits/{habitId}/no-excuse")
    public ResponseEntity<Map<String, Boolean>> toggleNoExcuse(@PathVariable UUID habitId) {
        boolean noExcuse = trackerService.toggleNoExcuse(securityUtils.getCurrentUserId(), habitId);
        return ResponseEntity.ok(Map.of("noExcuse", noExcuse));
    }

    @GetMapping("/rules")
    public ResponseEntity<List<RuleResponse>> getRules() {
        return ResponseEntity.ok(trackerService.getRules(securityUtils.getCurrentUserId()));
    }

    @PutMapping("/rules")
    public ResponseEntity<List<RuleResponse>> saveRules(@Valid @RequestBody SaveRulesRequest req) {
        return ResponseEntity.ok(trackerService.saveRules(securityUtils.getCurrentUserId(), req));
    }

    @DeleteMapping("/{templateId}")
    public ResponseEntity<Void> deleteTemplate(@PathVariable UUID templateId) {
        trackerService.deleteTemplate(securityUtils.getCurrentUserId(), templateId);
        return ResponseEntity.noContent().build();
    }
}
