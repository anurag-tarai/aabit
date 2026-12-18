package com.aabit.backend.tasks.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "task_item")
@Getter @Setter @NoArgsConstructor @AllArgsConstructor @Builder
public class TaskItem {

    public enum Priority { HIGH, MEDIUM, LOW }
    public enum Status { TODO, IN_PROGRESS, DONE }

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "category_id", nullable = false)
    private UUID categoryId;

    @Column(nullable = false, length = 255)
    private String title;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 12)
    private Priority priority;

    @Column(nullable = false)
    private OffsetDateTime deadline;

    @Column(name = "estimated_minutes", nullable = false)
    private Integer estimatedMinutes;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Status status;

    @Column(name = "spent_seconds", nullable = false)
    private Long spentSeconds;

    @Column(name = "extra_seconds", nullable = false)
    private Long extraSeconds;

    @Column(name = "active_session_start")
    private OffsetDateTime activeSessionStart;

    @Column(name = "is_paused", nullable = false)
    private Boolean isPaused;

    @Column(name = "pause_started_at")
    private OffsetDateTime pauseStartedAt;

    @Column(name = "pause_reason", length = 80)
    private String pauseReason;

    @Column(columnDefinition = "TEXT")
    private String note;

    @Column(name = "completed_at")
    private OffsetDateTime completedAt;

    @Column(name = "completed_late", nullable = false)
    private Boolean completedLate;

    @Column(name = "allow_reschedule", nullable = false)
    private Boolean allowReschedule;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt;

    @PrePersist
    void onCreate() {
        if (createdAt == null) createdAt = OffsetDateTime.now();
        if (status == null) status = Status.TODO;
        if (priority == null) priority = Priority.MEDIUM;
        if (spentSeconds == null) spentSeconds = 0L;
        if (extraSeconds == null) extraSeconds = 0L;
        if (isPaused == null) isPaused = false;
        if (completedLate == null) completedLate = false;
        if (allowReschedule == null) allowReschedule = false;
        if (note == null) note = "";
    }
}
