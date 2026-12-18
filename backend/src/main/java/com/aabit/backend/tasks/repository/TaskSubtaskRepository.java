package com.aabit.backend.tasks.repository;

import com.aabit.backend.tasks.entity.TaskSubtask;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface TaskSubtaskRepository extends JpaRepository<TaskSubtask, UUID> {
    List<TaskSubtask> findByTaskIdOrderBySortOrderAscCreatedAtAsc(UUID taskId);
    List<TaskSubtask> findByTaskIdInOrderBySortOrderAscCreatedAtAsc(List<UUID> taskIds);
}
