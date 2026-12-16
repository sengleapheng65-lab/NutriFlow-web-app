package com.nutriflow.backend.controller;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Map;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.nutriflow.backend.ApiTestSupport;
import com.nutriflow.backend.model.PasswordResetToken;
import com.nutriflow.backend.model.User;
import com.nutriflow.backend.repository.PasswordResetTokenRepository;
import com.nutriflow.backend.repository.UserRepository;

/** Reset links work once, only before they expire, and only with the exact token. */
@SpringBootTest
@AutoConfigureMockMvc
class PasswordResetFlowTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper objectMapper;
    @Autowired UserRepository users;
    @Autowired PasswordResetTokenRepository tokens;
    ApiTestSupport api;

    @BeforeEach
    void setUp() {
        api = new ApiTestSupport(mvc, objectMapper);
    }

    /** Stores a token the same way PasswordResetService does: only its SHA-256 hash. */
    private void storeToken(String email, String rawToken, Instant expiresAt) throws Exception {
        User user = users.findByEmailIgnoreCase(email).orElseThrow();
        String hash = Base64.getUrlEncoder().encodeToString(
            MessageDigest.getInstance("SHA-256").digest(rawToken.getBytes(StandardCharsets.UTF_8)));
        tokens.save(new PasswordResetToken(hash, expiresAt, user));
    }

    private ResultActions reset(String rawToken, String newPassword) throws Exception {
        return mvc.perform(api.withCsrf(post("/api/auth/reset-password"), new MockHttpSession())
            .contentType(MediaType.APPLICATION_JSON)
            .content(api.json(Map.of("token", rawToken, "password", newPassword))));
    }

    @Test
    void validTokenResetsThePasswordOnce() throws Exception {
        api.register("reset@example.com", "old-password");
        storeToken("reset@example.com", "valid-token", Instant.now().plus(Duration.ofMinutes(30)));

        reset("valid-token", "new-password").andExpect(status().isOk());
        api.login("reset@example.com", "new-password");

        // The same link cannot be used a second time.
        reset("valid-token", "another-password").andExpect(status().isBadRequest());
    }

    @Test
    void expiredTokenIsRejected() throws Exception {
        api.register("expired@example.com", "old-password");
        storeToken("expired@example.com", "expired-token", Instant.now().minus(Duration.ofMinutes(1)));

        reset("expired-token", "new-password").andExpect(status().isBadRequest());
        api.login("expired@example.com", "old-password");
    }

    @Test
    void unknownTokenAndShortPasswordAreRejected() throws Exception {
        reset("no-such-token", "new-password").andExpect(status().isBadRequest());

        api.register("short@example.com", "old-password");
        storeToken("short@example.com", "short-token", Instant.now().plus(Duration.ofMinutes(30)));
        reset("short-token", "short").andExpect(status().isBadRequest());
    }
}
