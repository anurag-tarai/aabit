package com.aabit.backend.tasks.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "task_subtask")
@Getter @Setter @NoArgsConstructor @AllArgsConstructor @Builder
public class TaskSubtask {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "task_id", nullable = false)
    private UUID taskId;

    @Column(nullable = false, length = 255)
    private String title;

    @Column(nullable = false)
    private Boolean done;

    @Column(name = "sort_order", nullable = false)
    private Integer sortOrder;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt;

    @PrePersist
    void onCreate() {
        if (createdAt == null) createdAt = OffsetDateTime.now();
        if (done == null) done = false;
        if (sortOrder == null) sortOrder = 0;
    }
}
