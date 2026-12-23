package com.aabit.backend.experience.controller;

import com.aabit.backend.experience.entity.Tag;
import com.aabit.backend.experience.service.ExperienceService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/tags")
@RequiredArgsConstructor
public class TagController {

    public record TagResponse(UUID id, String name) {
        public static TagResponse from(Tag t) {
            return new TagResponse(t.getId(), t.getName());
        }
    }

    private final ExperienceService experienceService;

    @GetMapping
    public ResponseEntity<List<TagResponse>> getAllUserTags(@AuthenticationPrincipal String email) {
        return ResponseEntity.ok(
                experienceService.getActiveUserTags(email).stream()
                        .map(TagResponse::from)
                        .toList()
        );
    }

    @PutMapping("/{id}")
    public ResponseEntity<TagResponse> updateTag(
            @PathVariable UUID id,
            @RequestBody Map<String, String> payload,
            @AuthenticationPrincipal String email) {

        String newName = payload.get("name");
        if (newName == null || newName.trim().isEmpty()) {
            return ResponseEntity.badRequest().build();
        }

        return ResponseEntity.ok(TagResponse.from(experienceService.renameUserTag(id, newName, email)));
    }
}
