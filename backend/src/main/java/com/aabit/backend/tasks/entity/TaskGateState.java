package com.aabit.backend.tasks.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "task_gate_state")
@Getter @Setter @NoArgsConstructor @AllArgsConstructor @Builder
public class TaskGateState {

    @Id
    @Column(name = "user_id")
    private UUID userId;

    @Column(name = "medium_cleared", nullable = false)
    private Boolean mediumCleared;

    @Column(name = "medium_progress", nullable = false)
    private Integer mediumProgress;

    @Column(name = "low_cleared", nullable = false)
    private Boolean lowCleared;

    @Column(name = "low_progress", nullable = false)
    private Integer lowProgress;

    @Column(name = "updated_at", nullable = false)
    private OffsetDateTime updatedAt;

    @PrePersist
    @PreUpdate
    void onSave() {
        updatedAt = OffsetDateTime.now();
        if (mediumCleared == null) mediumCleared = false;
        if (mediumProgress == null) mediumProgress = 0;
        if (lowCleared == null) lowCleared = false;
        if (lowProgress == null) lowProgress = 0;
    }
}
