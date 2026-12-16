package com.aabit.backend.backup.controller;

import com.aabit.backend.auth.util.SecurityUtils;
import com.aabit.backend.backup.service.GitHubBackupService;
import com.aabit.backend.backup.service.GitHubBackupService.BackupConfigDto;
import com.aabit.backend.backup.service.GitHubBackupService.UpdateBackupConfigRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/v1/backups")
@RequiredArgsConstructor
public class BackupController {

    private final GitHubBackupService backupService;
    private final SecurityUtils securityUtils;

    @GetMapping("/config")
    public ResponseEntity<BackupConfigDto> getConfig() {
        return ResponseEntity.ok(backupService.getConfig(securityUtils.getCurrentUserId()));
    }

    @PutMapping("/config")
    public ResponseEntity<BackupConfigDto> saveConfig(@RequestBody UpdateBackupConfigRequest req) {
        return ResponseEntity.ok(backupService.saveConfig(securityUtils.getCurrentUserId(), req));
    }

    @PostMapping("/now")
    public ResponseEntity<Map<String, String>> backupNow() {
        String status = backupService.runBackupForUser(securityUtils.getCurrentUserId(), true);
        return ResponseEntity.ok(Map.of("status", status));
    }

    @GetMapping("/export")
    public ResponseEntity<String> exportJson() {
        String json = backupService.exportSnapshotJson(securityUtils.getCurrentUserId());
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"aabit_backup.json\"")
                .contentType(MediaType.APPLICATION_JSON)
                .body(json);
    }
}
