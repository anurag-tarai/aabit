package com.aabit.backend.tasks.repository;

import com.aabit.backend.tasks.entity.TaskItem;
import com.aabit.backend.tasks.entity.TaskItem.Status;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface TaskItemRepository extends JpaRepository<TaskItem, UUID> {
    List<TaskItem> findByUserIdOrderByDeadlineAsc(UUID userId);
    List<TaskItem> findByUserIdAndStatusNot(UUID userId, Status status);
    Optional<TaskItem> findByIdAndUserId(UUID id, UUID userId);
    Optional<TaskItem> findFirstByUserIdAndStatus(UUID userId, Status status);
    long countByCategoryId(UUID categoryId);
}
