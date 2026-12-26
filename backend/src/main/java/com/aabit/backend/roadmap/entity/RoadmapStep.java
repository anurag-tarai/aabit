package com.aabit.backend.roadmap.entity;

import jakarta.persistence.*;
import lombok.*;

import java.util.UUID;

@Entity
@Table(name = "roadmap_step")
@Getter @Setter @NoArgsConstructor @AllArgsConstructor @Builder
public class RoadmapStep {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "project_id", nullable = false)
    private UUID projectId;

    @Column(name = "sprint_num", nullable = false)
    private Integer sprintNum;

    @Column(name = "sprint_label", nullable = false, length = 120)
    private String sprintLabel;

    @Column(name = "day_range", nullable = false, length = 60)
    private String dayRange;

    @Column(nullable = false, length = 255)
    private String title;

    @Column(name = "resource_url", columnDefinition = "TEXT")
    private String resourceUrl;

    @Column(columnDefinition = "TEXT")
    private String assignment;

    @Column(nullable = false)
    private Boolean completed;

    @Column(name = "sort_order", nullable = false)
    private Integer sortOrder;

    @Column(name = "target_minutes", nullable = false)
    private Integer targetMinutes;

    @PrePersist
    void onCreate() {
        if (completed == null) completed = false;
        if (targetMinutes == null || targetMinutes <= 0) targetMinutes = 30;
    }
}
