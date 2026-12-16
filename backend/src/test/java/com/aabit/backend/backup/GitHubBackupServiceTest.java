package com.aabit.backend.backup;

import com.aabit.backend.backup.repository.BackupConfigRepository;
import com.aabit.backend.backup.service.GitHubBackupService;
import com.aabit.backend.roadmap.repository.RoadmapActivityLogRepository;
import com.aabit.backend.roadmap.repository.RoadmapProjectRepository;
import com.aabit.backend.roadmap.repository.RoadmapStepRepository;
import com.aabit.backend.tracker.repository.ArcRuleRepository;
import com.aabit.backend.tracker.repository.TrackerDailyLogRepository;
import com.aabit.backend.tracker.repository.TrackerHabitRepository;
import com.aabit.backend.tracker.repository.TrackerTemplateRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

@ExtendWith(MockitoExtension.class)
class GitHubBackupServiceTest {

    @Mock BackupConfigRepository configRepo;
    @Mock TrackerTemplateRepository templateRepo;
    @Mock TrackerHabitRepository habitRepo;
    @Mock TrackerDailyLogRepository logRepo;
    @Mock ArcRuleRepository ruleRepo;
    @Mock RoadmapProjectRepository projectRepo;
    @Mock RoadmapStepRepository stepRepo;
    @Mock RoadmapActivityLogRepository activityRepo;
    @Mock ObjectMapper objectMapper;

    @InjectMocks GitHubBackupService service;

    @Test
    void keepsOnlyFiveNewestSnapshots() {
        List<String> files = List.of(
                "backup_20261216_100000.json",
                "backup_20261216_110000.json",
                "backup_20261216_120000.json",
                "backup_20261216_130000.json",
                "backup_20261216_140000.json",
                "backup_20261216_150000.json",
                "backup_20261216_160000.json",
                "README.md"
        );

        List<String> toDelete = service.selectSnapshotsToDelete(files);
        assertEquals(2, toDelete.size());
        assertTrue(toDelete.contains("backup_20261216_100000.json"));
        assertTrue(toDelete.contains("backup_20261216_110000.json"));
        assertFalse(toDelete.contains("README.md"));
    }
}
