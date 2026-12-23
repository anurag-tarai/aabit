package com.aabit.backend.auth.util;

import com.aabit.backend.exception.AppException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

import java.io.ByteArrayInputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.PublicKey;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;
import java.time.Instant;
import java.util.Base64;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Component
@RequiredArgsConstructor
@Slf4j
public class FirebaseTokenVerifier {

    private static final String CERTS_URL =
            "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";

    private final ObjectMapper objectMapper;
    private final HttpClient httpClient = HttpClient.newHttpClient();

    @Value("${aabit.firebase.project-id:}")
    private String projectId;

    private final Map<String, PublicKey> keyCache = new ConcurrentHashMap<>();
    private volatile Instant cacheExpiry = Instant.EPOCH;

    public record FirebaseUserClaims(String uid, String email, boolean emailVerified, String name) {}

    public FirebaseUserClaims verify(String idToken) {
        if (projectId == null || projectId.isBlank()) {
            throw new AppException(HttpStatus.SERVICE_UNAVAILABLE,
                    "Firebase authentication is not configured on the server yet.");
        }
        if (idToken == null || idToken.isBlank()) {
            throw new AppException(HttpStatus.BAD_REQUEST, "Firebase ID token is required.");
        }

        try {
            String kid = extractKid(idToken);
            PublicKey key = getPublicKey(kid);

            Claims claims = Jwts.parserBuilder()
                    .setSigningKey(key)
                    .requireIssuer("https://securetoken.google.com/" + projectId)
                    .requireAudience(projectId)
                    .build()
                    .parseClaimsJws(idToken)
                    .getBody();

            String uid = claims.getSubject();
            String email = claims.get("email", String.class);
            Boolean verified = claims.get("email_verified", Boolean.class);
            String name = claims.get("name", String.class);

            if (uid == null || uid.isBlank() || email == null || email.isBlank()) {
                throw new AppException(HttpStatus.UNAUTHORIZED, "Invalid Firebase token claims.");
            }
            return new FirebaseUserClaims(
                    uid,
                    email.trim().toLowerCase(),
                    Boolean.TRUE.equals(verified),
                    name != null && !name.isBlank() ? name.trim() : email.split("@")[0]
            );
        } catch (AppException ex) {
            throw ex;
        } catch (Exception ex) {
            log.warn("Firebase token verification failed: {}", ex.getMessage());
            throw new AppException(HttpStatus.UNAUTHORIZED, "Invalid or expired Firebase session.");
        }
    }

    private String extractKid(String jwt) throws Exception {
        String[] parts = jwt.split("\\.");
        if (parts.length < 2) {
            throw new AppException(HttpStatus.UNAUTHORIZED, "Malformed Firebase token.");
        }
        byte[] headerBytes = Base64.getUrlDecoder().decode(parts[0]);
        Map<String, Object> header = objectMapper.readValue(headerBytes, new TypeReference<>() {});
        Object kid = header.get("kid");
        if (kid == null) {
            throw new AppException(HttpStatus.UNAUTHORIZED, "Missing key ID in Firebase token.");
        }
        return kid.toString();
    }

    private PublicKey getPublicKey(String kid) throws Exception {
        if (Instant.now().isAfter(cacheExpiry) || !keyCache.containsKey(kid)) {
            refreshKeys();
        }
        PublicKey key = keyCache.get(kid);
        if (key == null) {
            throw new AppException(HttpStatus.UNAUTHORIZED, "Unrecognized Firebase signing key.");
        }
        return key;
    }

    private synchronized void refreshKeys() throws Exception {
        HttpRequest req = HttpRequest.newBuilder().uri(URI.create(CERTS_URL)).GET().build();
        HttpResponse<String> res = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
        if (res.statusCode() != 200) {
            throw new IllegalStateException("Failed to fetch Google public certificates: HTTP " + res.statusCode());
        }
        Map<String, String> certs = objectMapper.readValue(res.body(), new TypeReference<>() {});
        CertificateFactory cf = CertificateFactory.getInstance("X.509");
        keyCache.clear();
        for (Map.Entry<String, String> entry : certs.entrySet()) {
            X509Certificate cert = (X509Certificate) cf.generateCertificate(
                    new ByteArrayInputStream(entry.getValue().getBytes(StandardCharsets.UTF_8)));
            keyCache.put(entry.getKey(), cert.getPublicKey());
        }
        cacheExpiry = Instant.now().plusSeconds(3600);
    }
}
