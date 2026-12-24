package com.aabit.backend.timeline.controller;

import com.aabit.backend.auth.util.SecurityUtils;
import com.aabit.backend.timeline.dto.TimelineDtos.*;
import com.aabit.backend.timeline.service.TimelineService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/timeline")
@RequiredArgsConstructor
public class TimelineController {

    private final TimelineService timelineService;
    private final SecurityUtils securityUtils;

    @GetMapping
    public ResponseEntity<TimelineRangeResponse> getTimeline(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(required = false, defaultValue = TimelineService.DEFAULT_TIMEZONE) String tz) {
        return ResponseEntity.ok(timelineService.getTimeline(securityUtils.getCurrentUserId(), from, to, tz));
    }

    @PutMapping("/highlights/{date}")
    public ResponseEntity<HighlightResponse> upsertHighlight(
            @PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
            @RequestBody(required = false) UpsertHighlightRequest req) {
        return ResponseEntity.ok(timelineService.upsertHighlight(securityUtils.getCurrentUserId(), date, req));
    }

    @PostMapping("/events")
    public ResponseEntity<TimelineEventResponse> createEvent(
            @Valid @RequestBody CreateTimelineEventRequest req) {
        return ResponseEntity.ok(timelineService.createEvent(securityUtils.getCurrentUserId(), req));
    }

    @DeleteMapping("/events/{id}")
    public ResponseEntity<Void> deleteEvent(@PathVariable UUID id) {
        timelineService.deleteEvent(securityUtils.getCurrentUserId(), id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/tasks")
    public ResponseEntity<TimelineTaskDto> createTask(
            @Valid @RequestBody CreateTimelineTaskRequest req) {
        return ResponseEntity.ok(timelineService.createTask(securityUtils.getCurrentUserId(), req));
    }
}
