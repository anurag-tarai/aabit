package com.aabit.backend.tracker.repository;

import com.aabit.backend.tracker.entity.TrackerHabit;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface TrackerHabitRepository extends JpaRepository<TrackerHabit, UUID> {
    List<TrackerHabit> findByTemplateIdOrderBySortOrderAsc(UUID templateId);
}
