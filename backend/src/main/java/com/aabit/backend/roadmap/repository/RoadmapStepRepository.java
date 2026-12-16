package com.aabit.backend.roadmap.repository;

import com.aabit.backend.roadmap.entity.RoadmapStep;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface RoadmapStepRepository extends JpaRepository<RoadmapStep, UUID> {
    List<RoadmapStep> findByProjectIdOrderBySortOrderAsc(UUID projectId);
    List<RoadmapStep> findByProjectIdInOrderBySortOrderAsc(Collection<UUID> projectIds);
}
