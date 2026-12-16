package com.aabit.backend.tracker.repository;

import com.aabit.backend.tracker.entity.ArcRule;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface ArcRuleRepository extends JpaRepository<ArcRule, UUID> {
    List<ArcRule> findByUserIdOrderByRuleGroupAscSortOrderAsc(UUID userId);
    void deleteByUserId(UUID userId);
}
