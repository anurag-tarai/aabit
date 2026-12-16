package com.aabit.backend.roadmap.repository;

import com.aabit.backend.roadmap.entity.RoadmapActivityLog;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface RoadmapActivityLogRepository extends JpaRepository<RoadmapActivityLog, UUID> {
    List<RoadmapActivityLog> findByProjectIdInOrderByStartedAtDesc(Collection<UUID> projectIds);
    List<RoadmapActivityLog> findByUserIdOrderByStartedAtDesc(UUID userId);
}
