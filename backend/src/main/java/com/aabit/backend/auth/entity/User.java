package com.aabit.backend.auth.entity;

import jakarta.persistence.*;
import lombok.*;
import java.util.UUID;

@Entity
@Table(name = "user_account")
@Getter @Setter @NoArgsConstructor @AllArgsConstructor
public class User {
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(unique = true, nullable = false)
    private String email;

    @Column(nullable = false)
    private String name;

    @Column(name = "vault_pin_wrapped", columnDefinition = "TEXT")
    private String vaultPinWrapped;

    @Column(name = "vault_phrase_wrapped", columnDefinition = "TEXT")
    private String vaultPhraseWrapped;

    @Column(name = "password_hash")
    private String passwordHash;

    @Column(name = "firebase_uid", unique = true, length = 128)
    private String firebaseUid;

    @Column(name = "email_verified", nullable = false)
    private Boolean emailVerified = false;

    @Column(name = "login_method", nullable = false, length = 24)
    private String loginMethod = "LEGACY_PASSWORD";

    @PrePersist
    void onCreate() {
        if (emailVerified == null) emailVerified = false;
        if (loginMethod == null || loginMethod.isBlank()) loginMethod = "LEGACY_PASSWORD";
    }
}