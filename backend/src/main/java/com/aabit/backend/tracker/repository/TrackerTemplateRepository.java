package com.aabit.backend.tracker.repository;

import com.aabit.backend.tracker.entity.TrackerTemplate;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface TrackerTemplateRepository extends JpaRepository<TrackerTemplate, UUID> {
    Optional<TrackerTemplate> findFirstByUserIdAndIsActiveTrueOrderByCreatedAtDesc(UUID userId);
    List<TrackerTemplate> findByUserIdOrderByCreatedAtDesc(UUID userId);
    List<TrackerTemplate> findByUserIdAndLineageIdOrderByVersionDesc(UUID userId, UUID lineageId);
    Optional<TrackerTemplate> findByIdAndUserId(UUID id, UUID userId);
}
