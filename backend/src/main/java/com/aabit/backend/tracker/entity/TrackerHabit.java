package com.aabit.backend.tracker.entity;

import jakarta.persistence.*;
import lombok.*;

import java.util.UUID;

@Entity
@Table(name = "tracker_habit")
@Getter @Setter @NoArgsConstructor @AllArgsConstructor @Builder
public class TrackerHabit {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "template_id", nullable = false)
    private UUID templateId;

    @Column(nullable = false, length = 80)
    private String category;

    @Column(nullable = false, length = 255)
    private String name;

    @Column(name = "sort_order", nullable = false)
    private Integer sortOrder;

    @Column(name = "no_excuse", nullable = false)
    private Boolean noExcuse;

    @PrePersist
    void onCreate() {
        if (noExcuse == null) noExcuse = false;
    }
}
