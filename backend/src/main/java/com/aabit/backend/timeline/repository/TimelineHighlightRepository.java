package com.aabit.backend.timeline.repository;

import com.aabit.backend.timeline.entity.TimelineHighlight;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface TimelineHighlightRepository extends JpaRepository<TimelineHighlight, UUID> {
    List<TimelineHighlight> findByUserIdAndHighlightDateBetweenOrderByHighlightDateAsc(
            UUID userId, LocalDate start, LocalDate end);

    List<TimelineHighlight> findByUserIdOrderByHighlightDateAsc(UUID userId);

    Optional<TimelineHighlight> findByUserIdAndHighlightDate(UUID userId, LocalDate highlightDate);
}
