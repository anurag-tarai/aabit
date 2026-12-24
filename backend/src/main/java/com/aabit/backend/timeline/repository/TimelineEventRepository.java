package com.aabit.backend.timeline.repository;

import com.aabit.backend.timeline.entity.TimelineEvent;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface TimelineEventRepository extends JpaRepository<TimelineEvent, UUID> {
    List<TimelineEvent> findByUserIdAndEventDateBetweenOrderByEventDateAscCreatedAtAsc(
            UUID userId, LocalDate start, LocalDate end);

    List<TimelineEvent> findByUserIdOrderByEventDateAscCreatedAtAsc(UUID userId);

    Optional<TimelineEvent> findByIdAndUserId(UUID id, UUID userId);
}
