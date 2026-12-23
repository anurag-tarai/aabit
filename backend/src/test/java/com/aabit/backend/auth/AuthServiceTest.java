package com.aabit.backend.auth;

import com.aabit.backend.auth.dto.AuthDtos.*;
import com.aabit.backend.auth.dto.AuthResponse;
import com.aabit.backend.auth.dto.LoginRequest;
import com.aabit.backend.auth.entity.User;
import com.aabit.backend.auth.repository.UserRepository;
import com.aabit.backend.auth.service.AuthService;
import com.aabit.backend.auth.util.FirebaseTokenVerifier;
import com.aabit.backend.auth.util.FirebaseTokenVerifier.FirebaseUserClaims;
import com.aabit.backend.auth.util.JwtProvider;
import com.aabit.backend.exception.AppException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class AuthServiceTest {

    @Mock UserRepository userRepo;
    @Mock JwtProvider jwtProvider;
    @Mock PasswordEncoder passwordEncoder;
    @Mock FirebaseTokenVerifier firebaseTokenVerifier;

    @InjectMocks AuthService authService;

    @Test
    void loginRejectsUnknownEmailWithoutAutoRegistering() {
        when(userRepo.findByEmail("unknown@example.com")).thenReturn(Optional.empty());
        AppException ex = assertThrows(AppException.class,
                () -> authService.login(new LoginRequest("unknown@example.com", "secret123")));
        assertEquals(HttpStatus.UNAUTHORIZED, ex.getStatus());
        verify(userRepo, never()).save(any());
    }

    @Test
    void registerCreatesLegacyUserAndRejectsDuplicate() {
        when(userRepo.existsByEmail("new@example.com")).thenReturn(false);
        when(passwordEncoder.encode("secret123")).thenReturn("hashed");
        when(userRepo.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(jwtProvider.generateToken("new@example.com")).thenReturn("jwt-token");

        AuthResponse res = authService.register(new RegisterRequest("new@example.com", "secret123", "New User"));
        assertEquals("LEGACY_PASSWORD", res.loginMethod());
        assertFalse(res.emailVerified());
        assertFalse(res.firebaseLinked());

        when(userRepo.existsByEmail("new@example.com")).thenReturn(true);
        AppException dup = assertThrows(AppException.class,
                () -> authService.register(new RegisterRequest("new@example.com", "secret123", "New User")));
        assertEquals(HttpStatus.CONFLICT, dup.getStatus());
    }

    @Test
    void linkFirebaseFixesTypoEmailAndRetiresLegacyPassword() {
        UUID userId = UUID.randomUUID();
        User legacy = new User(userId, "anurag@gmial.com", "Anurag", null, null, "hashed", null, false, "LEGACY_PASSWORD");

        when(userRepo.findById(userId)).thenReturn(Optional.of(legacy));
        when(firebaseTokenVerifier.verify("fb-token"))
                .thenReturn(new FirebaseUserClaims("fb-uid-1", "anurag@gmail.com", true, "Anurag"));
        when(userRepo.findByFirebaseUid("fb-uid-1")).thenReturn(Optional.empty());
        when(userRepo.findByEmail("anurag@gmail.com")).thenReturn(Optional.empty());
        when(userRepo.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(jwtProvider.generateToken("anurag@gmail.com")).thenReturn("new-jwt");

        AuthResponse res = authService.linkFirebase(userId, new LinkFirebaseRequest("fb-token", "FIREBASE_ONLY"));
        assertEquals("anurag@gmail.com", res.email());
        assertTrue(res.emailVerified());
        assertTrue(res.firebaseLinked());
        assertEquals("FIREBASE_ONLY", res.loginMethod());
        assertNull(legacy.getPasswordHash());
    }

    @Test
    void mergeLegacyMovesGoogleIdentityToOldAccountAndDeletesStub() {
        UUID stubId = UUID.randomUUID();
        UUID oldId = UUID.randomUUID();
        User googleStub = new User(stubId, "anurag@gmail.com", "Anurag", null, null, null, "fb-uid-1", true, "FIREBASE_ONLY");
        User oldAccount = new User(oldId, "anurag@gmial.com", "Anurag Old", "pin-wrap", "phrase-wrap", "hashed", null, false, "LEGACY_PASSWORD");

        when(userRepo.findById(stubId)).thenReturn(Optional.of(googleStub));
        when(userRepo.findByEmail("anurag@gmial.com")).thenReturn(Optional.of(oldAccount));
        when(passwordEncoder.matches("oldpass", "hashed")).thenReturn(true);
        when(userRepo.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(jwtProvider.generateToken("anurag@gmail.com")).thenReturn("merged-jwt");

        AuthResponse res = authService.mergeLegacyAccount(stubId, new MergeLegacyRequest("anurag@gmial.com", "oldpass", "FIREBASE_ONLY"));
        assertEquals("anurag@gmail.com", res.email());
        assertTrue(res.firebaseLinked());
        assertTrue(res.emailVerified());
        assertEquals("FIREBASE_ONLY", res.loginMethod());
        assertEquals("pin-wrap", oldAccount.getVaultPinWrapped());
        assertNull(oldAccount.getPasswordHash());
        verify(userRepo).delete(googleStub);
        verify(userRepo).flush();
    }
}
