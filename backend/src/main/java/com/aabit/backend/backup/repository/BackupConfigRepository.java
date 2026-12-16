package com.aabit.backend.backup.repository;

import com.aabit.backend.backup.entity.BackupConfig;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;

public interface BackupConfigRepository extends JpaRepository<BackupConfig, UUID> {
    Optional<BackupConfig> findByUserId(UUID userId);
}
