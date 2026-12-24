package com.aabit.backend.backup.service;

import com.aabit.backend.backup.entity.BackupConfig;
import com.aabit.backend.backup.repository.BackupConfigRepository;
import com.aabit.backend.roadmap.repository.RoadmapActivityLogRepository;
import com.aabit.backend.roadmap.repository.RoadmapProjectRepository;
import com.aabit.backend.roadmap.repository.RoadmapStepRepository;
import com.aabit.backend.tasks.repository.TaskCategoryRepository;
import com.aabit.backend.tasks.repository.TaskGateStateRepository;
import com.aabit.backend.tasks.repository.TaskItemRepository;
import com.aabit.backend.tasks.repository.TaskSubtaskRepository;
import com.aabit.backend.timeline.repository.TimelineEventRepository;
import com.aabit.backend.timeline.repository.TimelineHighlightRepository;
import com.aabit.backend.tracker.repository.ArcRuleRepository;
import com.aabit.backend.tracker.repository.TrackerDailyLogRepository;
import com.aabit.backend.tracker.repository.TrackerHabitRepository;
import com.aabit.backend.tracker.repository.TrackerTemplateRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.*;

@Slf4j
@Service
@RequiredArgsConstructor
public class GitHubBackupService {

    private static final DateTimeFormatter DATE_FMT = DateTimeFormatter.ofPattern("yyyy-MM-dd");

    private final BackupConfigRepository configRepo;
    private final TrackerTemplateRepository templateRepo;
    private final TrackerHabitRepository habitRepo;
    private final TrackerDailyLogRepository logRepo;
    private final ArcRuleRepository ruleRepo;
    private final RoadmapProjectRepository projectRepo;
    private final RoadmapStepRepository stepRepo;
    private final RoadmapActivityLogRepository activityRepo;
    private final TaskCategoryRepository taskCategoryRepo;
    private final TaskItemRepository taskItemRepo;
    private final TaskSubtaskRepository taskSubtaskRepo;
    private final TaskGateStateRepository taskGateRepo;
    private final TimelineEventRepository timelineEventRepo;
    private final TimelineHighlightRepository timelineHighlightRepo;
    private final ObjectMapper objectMapper;

    private final HttpClient httpClient = HttpClient.newHttpClient();

    public record BackupConfigDto(
            String githubRepo,
            String githubBranch,
            boolean hasToken,
            boolean enabled,
            OffsetDateTime lastBackupAt,
            String lastStatus
    ) {}

    public record UpdateBackupConfigRequest(
            String githubRepo,
            String githubBranch,
            String githubToken,
            boolean enabled
    ) {}

    @Transactional(readOnly = true)
    public BackupConfigDto getConfig(UUID userId) {
        return configRepo.findByUserId(userId)
                .map(c -> new BackupConfigDto(
                        c.getGithubRepo(),
                        c.getGithubBranch(),
                        c.getGithubToken() != null && !c.getGithubToken().isBlank(),
                        Boolean.TRUE.equals(c.getEnabled()),
                        c.getLastBackupAt(),
                        c.getLastStatus()))
                .orElse(new BackupConfigDto("", "main", false, false, null, "Not configured"));
    }

    @Transactional
    public BackupConfigDto saveConfig(UUID userId, UpdateBackupConfigRequest req) {
        BackupConfig cfg = configRepo.findByUserId(userId)
                .orElseGet(() -> BackupConfig.builder()
                        .userId(userId)
                        .githubRepo("")
                        .githubBranch("main")
                        .githubToken("")
                        .enabled(false)
                        .lastStatus("Configured")
                        .build());

        cfg.setGithubRepo(req.githubRepo() != null ? req.githubRepo().trim() : "");
        cfg.setGithubBranch(req.githubBranch() != null && !req.githubBranch().isBlank() ? req.githubBranch().trim() : "main");
        if (req.githubToken() != null && !req.githubToken().isBlank()) {
            cfg.setGithubToken(req.githubToken().trim());
        }
        cfg.setEnabled(req.enabled());
        cfg.setLastStatus(req.enabled() ? "Active (1-min dirty-write watcher)" : "Paused");
        BackupConfig saved = configRepo.save(cfg);

        return new BackupConfigDto(
                saved.getGithubRepo(),
                saved.getGithubBranch(),
                saved.getGithubToken() != null && !saved.getGithubToken().isBlank(),
                Boolean.TRUE.equals(saved.getEnabled()),
                saved.getLastBackupAt(),
                saved.getLastStatus()
        );
    }

    @Transactional(readOnly = true)
    public String exportSnapshotJson(UUID userId) {
        try {
            var templates = templateRepo.findByUserIdOrderByCreatedAtDesc(userId);
            var templateIds = templates.stream().map(t -> t.getId()).toList();
            var habits = templateIds.isEmpty() ? List.of()
                    : templates.stream().flatMap(t -> habitRepo.findByTemplateIdOrderBySortOrderAsc(t.getId()).stream()).toList();
            var logs = logRepo.findByUserId(userId);
            var rules = ruleRepo.findByUserIdOrderByRuleGroupAscSortOrderAsc(userId);
            var projects = projectRepo.findByUserIdOrderByCreatedAtDesc(userId);
            var projectIds = projects.stream().map(p -> p.getId()).toList();
            var steps = projectIds.isEmpty() ? List.of() : stepRepo.findByProjectIdInOrderBySortOrderAsc(projectIds);
            var activities = activityRepo.findByUserIdOrderByStartedAtDesc(userId);
            var taskCategories = taskCategoryRepo.findByUserIdOrderByCreatedAtAsc(userId);
            var taskItems = taskItemRepo.findByUserIdOrderByDeadlineAsc(userId);
            var taskIds = taskItems.stream().map(t -> t.getId()).toList();
            var taskSubtasks = taskIds.isEmpty() ? List.of()
                    : taskSubtaskRepo.findByTaskIdInOrderBySortOrderAscCreatedAtAsc(taskIds);
            var taskGateState = taskGateRepo.findById(userId).orElse(null);
            var timelineEvents = timelineEventRepo.findByUserIdOrderByEventDateAscCreatedAtAsc(userId);
            var timelineHighlights = timelineHighlightRepo.findByUserIdOrderByHighlightDateAsc(userId);

            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("exportedAt", OffsetDateTime.now(ZoneOffset.UTC).toString());
            payload.put("schema", "aabit-v3");
            payload.put("trackerTemplates", templates);
            payload.put("trackerHabits", habits);
            payload.put("trackerDailyLogs", logs);
            payload.put("arcRules", rules);
            payload.put("roadmapProjects", projects);
            payload.put("roadmapSteps", steps);
            payload.put("roadmapActivityLogs", activities);
            payload.put("taskCategories", taskCategories);
            payload.put("taskItems", taskItems);
            payload.put("taskSubtasks", taskSubtasks);
            payload.put("taskGateState", taskGateState);
            payload.put("timelineEvents", timelineEvents);
            payload.put("timelineHighlights", timelineHighlights);

            return objectMapper.writerWithDefaultPrettyPrinter().writeValueAsString(payload);
        } catch (Exception e) {
            throw new IllegalStateException("Failed to serialize backup snapshot: " + e.getMessage(), e);
        }
    }

    @Transactional
    public String runBackupForUser(UUID userId, boolean manual) {
        Optional<BackupConfig> cfgOpt = configRepo.findByUserId(userId);
        if (cfgOpt.isEmpty()) {
            return "Backup not configured";
        }
        BackupConfig cfg = cfgOpt.get();
        if (!manual && !Boolean.TRUE.equals(cfg.getEnabled())) {
            return "Backup paused";
        }
        if (cfg.getGithubRepo().isBlank() || cfg.getGithubToken().isBlank()) {
            String msg = "Missing GitHub repo or token";
            cfg.setLastStatus(msg);
            configRepo.save(cfg);
            return msg;
        }

        try {
            String json = exportSnapshotJson(userId);
            String filename = dailyBackupFilename(OffsetDateTime.now(ZoneOffset.UTC));
            String path = "backups/" + filename;

            pushFileToGitHub(cfg, path, json, "aabit: backup " + filename);

            cfg.setLastBackupAt(OffsetDateTime.now());
            cfg.setLastStatus("OK (" + filename + ")");
            configRepo.save(cfg);
            return cfg.getLastStatus();
        } catch (Exception e) {
            log.warn("GitHub backup failed for user {}: {}", userId, e.getMessage());
            cfg.setLastStatus("ERR: " + truncate(e.getMessage(), 200));
            configRepo.save(cfg);
            return cfg.getLastStatus();
        }
    }

    /**
     * One complete backup file per UTC date (updated in place on dirty writes; Git keeps intra-day history).
     */
    public String dailyBackupFilename(OffsetDateTime timestamp) {
        return "backup_" + DATE_FMT.format(timestamp.withOffsetSameInstant(ZoneOffset.UTC)) + ".json";
    }

    private void pushFileToGitHub(BackupConfig cfg, String path, String content, String message) throws Exception {
        String encoded = Base64.getEncoder().encodeToString(content.getBytes(StandardCharsets.UTF_8));
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("message", message);
        payload.put("content", encoded);
        payload.put("branch", cfg.getGithubBranch());

        String existingSha = fetchExistingFileSha(cfg, path);
        if (existingSha != null && !existingSha.isBlank()) {
            payload.put("sha", existingSha);
        }

        String body = objectMapper.writeValueAsString(payload);

        HttpRequest req = HttpRequest.newBuilder()
                .uri(URI.create("https://api.github.com/repos/" + cfg.getGithubRepo() + "/contents/" + path))
                .header("Authorization", "Bearer " + cfg.getGithubToken())
                .header("Accept", "application/vnd.github+json")
                .header("Content-Type", "application/json")
                .PUT(HttpRequest.BodyPublishers.ofString(body))
                .build();

        HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
        if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
            throw new IllegalStateException("GitHub PUT failed (" + resp.statusCode() + "): " + truncate(resp.body(), 150));
        }
    }

    private String fetchExistingFileSha(BackupConfig cfg, String path) throws Exception {
        HttpRequest getReq = HttpRequest.newBuilder()
                .uri(URI.create("https://api.github.com/repos/" + cfg.getGithubRepo() + "/contents/" + path + "?ref=" + cfg.getGithubBranch()))
                .header("Authorization", "Bearer " + cfg.getGithubToken())
                .header("Accept", "application/vnd.github+json")
                .GET()
                .build();

        HttpResponse<String> getResp = httpClient.send(getReq, HttpResponse.BodyHandlers.ofString());
        if (getResp.statusCode() == 404) {
            return null;
        }
        if (getResp.statusCode() != 200) {
            throw new IllegalStateException("GitHub GET failed (" + getResp.statusCode() + "): " + truncate(getResp.body(), 150));
        }
        JsonNode node = objectMapper.readTree(getResp.body());
        return node.hasNonNull("sha") ? node.get("sha").asText() : null;
    }

    private String truncate(String s, int max) {
        if (s == null) return "";
        return s.length() <= max ? s : s.substring(0, max);
    }
}
