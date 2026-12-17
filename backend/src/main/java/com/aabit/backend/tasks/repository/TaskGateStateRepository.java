package com.aabit.backend.tasks.repository;

import com.aabit.backend.tasks.entity.TaskGateState;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface TaskGateStateRepository extends JpaRepository<TaskGateState, UUID> {
}
