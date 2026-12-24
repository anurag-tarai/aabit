package com.aabit.backend.timeline.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "timeline_highlight")
@Getter @Setter @NoArgsConstructor @AllArgsConstructor @Builder
public class TimelineHighlight {

    public static final String FIXED_TAG = "day-highlight";

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "highlight_date", nullable = false)
    private LocalDate highlightDate;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String text;

    @Column(nullable = false, length = 40)
    private String tag;

    @Column(name = "experience_entry_id")
    private UUID experienceEntryId;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private OffsetDateTime updatedAt;

    @PrePersist
    void onCreate() {
        OffsetDateTime now = OffsetDateTime.now();
        if (createdAt == null) createdAt = now;
        if (updatedAt == null) updatedAt = now;
        if (tag == null || tag.isBlank()) tag = FIXED_TAG;
    }

    @PreUpdate
    void onUpdate() {
        updatedAt = OffsetDateTime.now();
        if (tag == null || tag.isBlank()) tag = FIXED_TAG;
    }
}
