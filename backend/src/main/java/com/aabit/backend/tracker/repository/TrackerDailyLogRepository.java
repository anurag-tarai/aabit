package com.aabit.backend.tracker.repository;

import com.aabit.backend.tracker.entity.TrackerDailyLog;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface TrackerDailyLogRepository extends JpaRepository<TrackerDailyLog, UUID> {
    List<TrackerDailyLog> findByUserIdAndHabitIdInAndLogDateBetween(
            UUID userId, Collection<UUID> habitIds, LocalDate start, LocalDate end);

    Optional<TrackerDailyLog> findByUserIdAndHabitIdAndLogDate(UUID userId, UUID habitId, LocalDate logDate);

    List<TrackerDailyLog> findByUserId(UUID userId);
}
