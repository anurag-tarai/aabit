package com.aabit.backend.backup;

import org.springframework.stereotype.Component;

import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Tracks users with uncommitted changes so the 1-minute GitHub backup scheduler
 * performs zero work when idle.
 */
@Component
public class BackupDirtyTracker {

    private final Set<UUID> dirtyUsers = ConcurrentHashMap.newKeySet();

    public void markDirty(UUID userId) {
        if (userId != null) {
            dirtyUsers.add(userId);
        }
    }

    public Set<UUID> drainDirtyUsers() {
        Set<UUID> snapshot = Set.copyOf(dirtyUsers);
        dirtyUsers.removeAll(snapshot);
        return snapshot;
    }

    public boolean isDirty(UUID userId) {
        return userId != null && dirtyUsers.contains(userId);
    }
}
