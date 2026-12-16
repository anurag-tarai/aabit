package com.aabit.backend.backup.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "backup_config")
@Getter @Setter @NoArgsConstructor @AllArgsConstructor @Builder
public class BackupConfig {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "user_id", nullable = false, unique = true)
    private UUID userId;

    @Column(name = "github_repo", nullable = false, length = 255)
    private String githubRepo;

    @Column(name = "github_branch", nullable = false, length = 80)
    private String githubBranch;

    @Column(name = "github_token", nullable = false, columnDefinition = "TEXT")
    private String githubToken;

    @Column(nullable = false)
    private Boolean enabled;

    @Column(name = "last_backup_at")
    private OffsetDateTime lastBackupAt;

    @Column(name = "last_status", length = 255)
    private String lastStatus;
}
