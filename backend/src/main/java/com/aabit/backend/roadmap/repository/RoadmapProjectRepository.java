package com.aabit.backend.roadmap.repository;

import com.aabit.backend.roadmap.entity.RoadmapProject;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface RoadmapProjectRepository extends JpaRepository<RoadmapProject, UUID> {
    List<RoadmapProject> findByUserIdOrderByCreatedAtDesc(UUID userId);
    Optional<RoadmapProject> findByIdAndUserId(UUID id, UUID userId);
    Optional<RoadmapProject> findFirstByUserIdAndStatus(UUID userId, String status);
}
