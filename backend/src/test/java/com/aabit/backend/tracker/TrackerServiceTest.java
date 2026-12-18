package com.aabit.backend.tracker;

import com.aabit.backend.backup.BackupDirtyTracker;
import com.aabit.backend.tracker.dto.TrackerDtos.*;
import com.aabit.backend.tracker.entity.TrackerDailyLog;
import com.aabit.backend.tracker.entity.TrackerHabit;
import com.aabit.backend.tracker.entity.TrackerTemplate;
import com.aabit.backend.tracker.repository.ArcRuleRepository;
import com.aabit.backend.tracker.repository.TrackerDailyLogRepository;
import com.aabit.backend.tracker.repository.TrackerHabitRepository;
import com.aabit.backend.tracker.repository.TrackerTemplateRepository;
import com.aabit.backend.tracker.service.TrackerService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class TrackerServiceTest {

    @Mock TrackerTemplateRepository templateRepo;
    @Mock TrackerHabitRepository habitRepo;
    @Mock TrackerDailyLogRepository logRepo;
    @Mock ArcRuleRepository ruleRepo;
    @Mock BackupDirtyTracker dirtyTracker;

    @InjectMocks TrackerService service;

    @Test
    void toggleHabitRejectsArchivedVersion() {
        UUID userId = UUID.randomUUID();
        UUID tplId = UUID.randomUUID();
        UUID habitId = UUID.randomUUID();

        when(habitRepo.findById(habitId)).thenReturn(Optional.of(
                TrackerHabit.builder().id(habitId).templateId(tplId).category("CHARACTER").name("10:30 Lock").sortOrder(0).build()));
        when(templateRepo.findByIdAndUserId(tplId, userId)).thenReturn(Optional.of(
                TrackerTemplate.builder().id(tplId).userId(userId).lineageId(UUID.randomUUID()).version(1).title("v1").isActive(false).build()));

        IllegalStateException ex = assertThrows(IllegalStateException.class,
                () -> service.toggleHabit(userId, new ToggleHabitRequest(habitId, LocalDate.now())));
        assertTrue(ex.getMessage().contains("immutable"));
    }

    @Test
    void forkCreatesIncrementedVersionAndMarksDirty() {
        UUID userId = UUID.randomUUID();
        UUID lineageId = UUID.randomUUID();
        UUID v1Id = UUID.randomUUID();
        TrackerTemplate v1 = TrackerTemplate.builder()
                .id(v1Id).userId(userId).lineageId(lineageId).version(1).title("Arc 1").isActive(true).build();

        when(templateRepo.findFirstByUserIdAndIsActiveTrueOrderByCreatedAtDesc(userId)).thenReturn(Optional.of(v1));
        when(habitRepo.findByTemplateIdOrderBySortOrderAsc(v1Id)).thenReturn(List.of());
        when(templateRepo.findByUserIdAndLineageIdOrderByVersionDesc(userId, lineageId)).thenReturn(List.of(v1));
        when(templateRepo.findByUserIdOrderByCreatedAtDesc(userId)).thenReturn(List.of(v1));
        when(templateRepo.save(any())).thenAnswer(inv -> {
            TrackerTemplate t = inv.getArgument(0);
            t.setId(UUID.randomUUID());
            return t;
        });
        when(habitRepo.saveAll(any())).thenAnswer(inv -> inv.getArgument(0));

        TemplateSummary res = service.forkActiveTracker(userId, new CreateTrackerRequest(
                "Arc 1", List.of(new HabitInput("CHARACTER", "10:30 Lock", true))));

        assertEquals(2, res.version());
        assertEquals(lineageId, res.lineageId());
        assertTrue(res.isActive());
        verify(dirtyTracker).markDirty(userId);
    }

    @Test
    void getWeekViewCalculatesMonSunRange() {
        UUID userId = UUID.randomUUID();
        UUID tplId = UUID.randomUUID();
        UUID habitId = UUID.randomUUID();
        LocalDate wed = LocalDate.of(2026, 12, 16);

        TrackerTemplate tpl = TrackerTemplate.builder()
                .id(tplId).userId(userId).lineageId(UUID.randomUUID()).version(1).title("Winter").isActive(true).build();
        TrackerHabit habit = TrackerHabit.builder()
                .id(habitId).templateId(tplId).category("CHARACTER").name("Naam Japa").sortOrder(0).build();

        when(templateRepo.findByUserIdOrderByCreatedAtDesc(userId)).thenReturn(List.of(tpl));
        when(habitRepo.findByTemplateIdOrderBySortOrderAsc(tplId)).thenReturn(List.of(habit));
        when(logRepo.findByUserIdAndHabitIdInAndLogDateBetween(eq(userId), any(), any(), any()))
                .thenReturn(List.of(TrackerDailyLog.builder()
                        .userId(userId).habitId(habitId).templateVersion(1).logDate(LocalDate.of(2026, 12, 14)).completed(true).build()));

        WeekViewResponse view = service.getWeekView(userId, wed, null);
        assertEquals(LocalDate.of(2026, 12, 14), view.weekStart());
        assertEquals(LocalDate.of(2026, 12, 20), view.weekEnd());
        assertEquals(1, view.rows().size());
        assertEquals(1, view.rows().get(0).doneDays());
    }
}
