package com.aabit.backend.auth.service;

import com.aabit.backend.auth.dto.AuthDtos.*;
import com.aabit.backend.auth.dto.AuthResponse;
import com.aabit.backend.auth.dto.LoginRequest;
import com.aabit.backend.auth.entity.User;
import com.aabit.backend.auth.repository.UserRepository;
import com.aabit.backend.auth.util.FirebaseTokenVerifier;
import com.aabit.backend.auth.util.FirebaseTokenVerifier.FirebaseUserClaims;
import com.aabit.backend.auth.util.JwtProvider;
import com.aabit.backend.exception.AppException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

@Service
@RequiredArgsConstructor
@Slf4j
public class AuthService {

    private final UserRepository userRepository;
    private final JwtProvider jwtProvider;
    private final PasswordEncoder passwordEncoder;
    private final FirebaseTokenVerifier firebaseTokenVerifier;

    @Transactional(readOnly = true)
    public AuthResponse login(LoginRequest request) {
        if (request.email() == null || request.email().isBlank()
                || request.password() == null || request.password().isBlank()) {
            throw new AppException(HttpStatus.BAD_REQUEST, "Email and password are required.");
        }
        String email = request.email().trim().toLowerCase();
        String password = request.password();

        User user = userRepository.findByEmail(email)
                .orElseThrow(() -> new AppException(HttpStatus.UNAUTHORIZED, "Invalid email or password."));

        if ("FIREBASE_ONLY".equals(user.getLoginMethod()) && (user.getPasswordHash() == null || user.getPasswordHash().isBlank())) {
            throw new AppException(HttpStatus.UNAUTHORIZED, "This account uses Google / Firebase sign-in.");
        }
        if (user.getPasswordHash() == null || !passwordEncoder.matches(password, user.getPasswordHash())) {
            throw new AppException(HttpStatus.UNAUTHORIZED, "Invalid email or password.");
        }

        return toAuthResponse(user);
    }

    @Transactional
    public AuthResponse register(RegisterRequest request) {
        String email = request.email().trim().toLowerCase();
        if (userRepository.existsByEmail(email)) {
            throw new AppException(HttpStatus.CONFLICT, "An account with this email already exists. Please sign in.");
        }
        String displayName = (request.name() != null && !request.name().isBlank())
                ? request.name().trim()
                : email.split("@")[0];

        User user = new User();
        user.setEmail(email);
        user.setName(displayName);
        user.setPasswordHash(passwordEncoder.encode(request.password()));
        user.setEmailVerified(false);
        user.setLoginMethod("LEGACY_PASSWORD");
        User saved = userRepository.save(user);

        return toAuthResponse(saved);
    }

    @Transactional
    public AuthResponse loginWithFirebase(FirebaseAuthRequest request) {
        FirebaseUserClaims claims = firebaseTokenVerifier.verify(request.idToken());

        User user = userRepository.findByFirebaseUid(claims.uid()).orElse(null);
        if (user == null) {
            user = userRepository.findByEmail(claims.email()).orElse(null);
            if (user != null) {
                user.setFirebaseUid(claims.uid());
                user.setEmailVerified(true);
                if ("LEGACY_PASSWORD".equals(user.getLoginMethod())) {
                    user.setLoginMethod("HYBRID");
                }
                user = userRepository.save(user);
            } else {
                User created = new User();
                created.setEmail(claims.email());
                created.setName(claims.name());
                created.setFirebaseUid(claims.uid());
                created.setEmailVerified(claims.emailVerified());
                created.setLoginMethod("FIREBASE_ONLY");
                user = userRepository.save(created);
            }
        } else if (claims.emailVerified() && !Boolean.TRUE.equals(user.getEmailVerified())) {
            user.setEmailVerified(true);
            user = userRepository.save(user);
        }

        return toAuthResponse(user);
    }

    @Transactional
    public AuthResponse linkFirebase(UUID userId, LinkFirebaseRequest request) {
        User current = userRepository.findById(userId)
                .orElseThrow(() -> new AppException(HttpStatus.NOT_FOUND, "User not found."));

        FirebaseUserClaims claims = firebaseTokenVerifier.verify(request.idToken());

        userRepository.findByFirebaseUid(claims.uid()).ifPresent(other -> {
            if (!other.getId().equals(current.getId())) {
                throw new AppException(HttpStatus.CONFLICT,
                        "This Google account is already linked to another Aabit account.");
            }
        });
        userRepository.findByEmail(claims.email()).ifPresent(other -> {
            if (!other.getId().equals(current.getId())) {
                throw new AppException(HttpStatus.CONFLICT,
                        "An account with " + claims.email() + " already exists.");
            }
        });

        String method = "HYBRID".equalsIgnoreCase(request.loginMethod()) ? "HYBRID" : "FIREBASE_ONLY";
        current.setEmail(claims.email());
        current.setFirebaseUid(claims.uid());
        current.setEmailVerified(true);
        current.setLoginMethod(method);
        if ("FIREBASE_ONLY".equals(method)) {
            current.setPasswordHash(null);
        }
        User saved = userRepository.save(current);
        return toAuthResponse(saved);
    }

    @Transactional
    public AuthResponse mergeLegacyAccount(UUID currentUserId, MergeLegacyRequest request) {
        User current = userRepository.findById(currentUserId)
                .orElseThrow(() -> new AppException(HttpStatus.NOT_FOUND, "Current account not found."));
        if (current.getFirebaseUid() == null || current.getFirebaseUid().isBlank()) {
            throw new AppException(HttpStatus.BAD_REQUEST, "Sign in with Google first before linking an older account.");
        }

        String oldEmail = request.oldEmail().trim().toLowerCase();
        User legacy = userRepository.findByEmail(oldEmail)
                .orElseThrow(() -> new AppException(HttpStatus.UNAUTHORIZED, "Invalid old email or password."));

        if (legacy.getId().equals(current.getId())) {
            throw new AppException(HttpStatus.BAD_REQUEST, "That is already your current account.");
        }
        if (legacy.getPasswordHash() == null || !passwordEncoder.matches(request.oldPassword(), legacy.getPasswordHash())) {
            throw new AppException(HttpStatus.UNAUTHORIZED, "Invalid old email or password.");
        }
        if (legacy.getFirebaseUid() != null && !legacy.getFirebaseUid().isBlank()) {
            throw new AppException(HttpStatus.CONFLICT, "That older account is already linked to another Google account.");
        }

        String googleUid = current.getFirebaseUid();
        String googleEmail = current.getEmail();
        boolean googleVerified = Boolean.TRUE.equals(current.getEmailVerified());
        String method = "HYBRID".equalsIgnoreCase(request.loginMethod()) ? "HYBRID" : "FIREBASE_ONLY";

        // Release unique constraints on the empty Google stub before moving them onto the legacy account
        userRepository.delete(current);
        userRepository.flush();

        legacy.setFirebaseUid(googleUid);
        legacy.setEmail(googleEmail);
        legacy.setEmailVerified(googleVerified);
        legacy.setLoginMethod(method);
        if ("FIREBASE_ONLY".equals(method)) {
            legacy.setPasswordHash(null);
        }
        User saved = userRepository.save(legacy);
        return toAuthResponse(saved);
    }

    @Transactional
    public AuthResponse updateEmail(UUID userId, UpdateEmailRequest request) {
        User current = userRepository.findById(userId)
                .orElseThrow(() -> new AppException(HttpStatus.NOT_FOUND, "User not found."));
        String nextEmail = request.email().trim().toLowerCase();
        userRepository.findByEmail(nextEmail).ifPresent(other -> {
            if (!other.getId().equals(current.getId())) {
                throw new AppException(HttpStatus.CONFLICT, "Email is already in use.");
            }
        });
        current.setEmail(nextEmail);
        current.setEmailVerified(false);
        User saved = userRepository.save(current);
        return toAuthResponse(saved);
    }

    @Transactional(readOnly = true)
    public UserAccountStatusResponse getAccountStatus(UUID userId) {
        User u = userRepository.findById(userId)
                .orElseThrow(() -> new AppException(HttpStatus.NOT_FOUND, "User not found."));
        return new UserAccountStatusResponse(
                u.getName(),
                u.getEmail(),
                Boolean.TRUE.equals(u.getEmailVerified()),
                u.getLoginMethod() != null ? u.getLoginMethod() : "LEGACY_PASSWORD",
                u.getFirebaseUid() != null && !u.getFirebaseUid().isBlank()
        );
    }

    private AuthResponse toAuthResponse(User user) {
        String token = jwtProvider.generateToken(user.getEmail());
        return new AuthResponse(
                token,
                user.getName(),
                user.getEmail(),
                Boolean.TRUE.equals(user.getEmailVerified()),
                user.getLoginMethod() != null ? user.getLoginMethod() : "LEGACY_PASSWORD",
                user.getFirebaseUid() != null && !user.getFirebaseUid().isBlank()
        );
    }
}
