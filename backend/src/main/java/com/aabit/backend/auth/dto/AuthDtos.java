package com.aabit.backend.auth.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public class AuthDtos {

    public record RegisterRequest(
            @NotBlank(message = "Email is required")
            @Email(message = "Enter a valid email address")
            String email,
            @NotBlank(message = "Password is required")
            @Size(min = 6, message = "Password must be at least 6 characters")
            String password,
            String name
    ) {}

    public record FirebaseAuthRequest(
            @NotBlank(message = "Firebase ID token is required")
            String idToken
    ) {}

    public record LinkFirebaseRequest(
            @NotBlank(message = "Google ID token is required")
            String idToken,
            String loginMethod // FIREBASE_ONLY or HYBRID
    ) {}

    public record MergeLegacyRequest(
            @NotBlank(message = "Old email is required")
            @Email(message = "Enter a valid email address")
            String oldEmail,
            @NotBlank(message = "Old password is required")
            String oldPassword,
            String loginMethod // FIREBASE_ONLY or HYBRID
    ) {}

    public record UpdateEmailRequest(
            @NotBlank(message = "Email is required")
            @Email(message = "Enter a valid email address")
            String email
    ) {}

    public record UserAccountStatusResponse(
            String name,
            String email,
            boolean emailVerified,
            String loginMethod,
            boolean firebaseLinked
    ) {}
}
