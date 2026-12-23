package com.aabit.backend.auth.controller;

import com.aabit.backend.auth.dto.*;
import com.aabit.backend.auth.dto.AuthDtos.*;
import com.aabit.backend.auth.service.AuthService;
import com.aabit.backend.auth.util.SecurityUtils;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/auth")
@RequiredArgsConstructor
public class AuthController {

    private final AuthService authService;
    private final SecurityUtils securityUtils;

    @PostMapping("/login")
    public ResponseEntity<AuthResponse> login(@RequestBody LoginRequest request) {
        return ResponseEntity.ok(authService.login(request));
    }

    @PostMapping("/register")
    public ResponseEntity<AuthResponse> register(@Valid @RequestBody RegisterRequest request) {
        return ResponseEntity.ok(authService.register(request));
    }

    @PostMapping("/firebase")
    public ResponseEntity<AuthResponse> loginWithFirebase(@Valid @RequestBody FirebaseAuthRequest request) {
        return ResponseEntity.ok(authService.loginWithFirebase(request));
    }

    @PostMapping("/link-firebase")
    public ResponseEntity<AuthResponse> linkFirebase(@Valid @RequestBody LinkFirebaseRequest request) {
        return ResponseEntity.ok(authService.linkFirebase(securityUtils.getCurrentUserId(), request));
    }

    @PostMapping("/merge-legacy")
    public ResponseEntity<AuthResponse> mergeLegacy(@Valid @RequestBody MergeLegacyRequest request) {
        return ResponseEntity.ok(authService.mergeLegacyAccount(securityUtils.getCurrentUserId(), request));
    }

    @PutMapping("/email")
    public ResponseEntity<AuthResponse> updateEmail(@Valid @RequestBody UpdateEmailRequest request) {
        return ResponseEntity.ok(authService.updateEmail(securityUtils.getCurrentUserId(), request));
    }

    @GetMapping("/me")
    public ResponseEntity<UserAccountStatusResponse> me() {
        return ResponseEntity.ok(authService.getAccountStatus(securityUtils.getCurrentUserId()));
    }

    @PostMapping("/logout")
    public ResponseEntity<Void> logout() {
        org.springframework.security.core.context.SecurityContextHolder.clearContext();
        return ResponseEntity.ok().build();
    }
}
