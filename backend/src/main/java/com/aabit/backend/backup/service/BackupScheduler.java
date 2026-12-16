package com.aabit.backend.backup.service;

import com.aabit.backend.backup.BackupDirtyTracker;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.util.Set;
import java.util.UUID;

@Slf4j
@Component
@RequiredArgsConstructor
public class BackupScheduler {

    private final BackupDirtyTracker dirtyTracker;
    private final GitHubBackupService backupService;

    @Scheduled(fixedRate = 60000)
    public void runRollingBackup() {
        Set<UUID> dirty = dirtyTracker.drainDirtyUsers();
        if (dirty.isEmpty()) {
            return;
        }
        for (UUID userId : dirty) {
            String status = backupService.runBackupForUser(userId, false);
            log.debug("1-min backup check for user {}: {}", userId, status);
        }
    }
}
