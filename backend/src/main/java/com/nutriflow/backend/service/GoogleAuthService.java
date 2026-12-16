package com.nutriflow.backend.service;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

/** Talks to Google's OAuth endpoints: exchanges sign-in codes and verifies ID tokens. */
@Service
public class GoogleAuthService {
    private static final String TOKEN_URL = "https://oauth2.googleapis.com/token";
    private static final String TOKEN_INFO_URL = "https://oauth2.googleapis.com/tokeninfo?id_token=";

    /** The verified Google account behind an ID token. */
    public record GoogleIdentity(String email, String name) {}

    private final HttpClient httpClient;
    private final ObjectMapper objectMapper;
    private final String clientId;
    private final String clientSecret;

    @Autowired
    public GoogleAuthService(
        ObjectMapper objectMapper,
        @Value("${app.google-client-id:}") String clientId,
        @Value("${app.google-client-secret:}") String clientSecret
    ) {
        this(HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build(), objectMapper, clientId, clientSecret);
    }

    GoogleAuthService(HttpClient httpClient, ObjectMapper objectMapper, String clientId, String clientSecret) {
        this.httpClient = httpClient;
        this.objectMapper = objectMapper;
        this.clientId = clientId == null ? "" : clientId;
        this.clientSecret = clientSecret == null ? "" : clientSecret;
    }

    public boolean isConfigured() {
        return !clientId.isBlank();
    }

    public boolean supportsCodeFlow() {
        return isConfigured() && !clientSecret.isBlank();
    }

    /** Exchanges an authorization code for an ID token and verifies it. */
    public GoogleIdentity verifyCode(String code, String redirectUri) throws IOException, InterruptedException {
        String form = "code=" + encode(code) + "&client_id=" + encode(clientId)
            + "&client_secret=" + encode(clientSecret) + "&redirect_uri=" + encode(redirectUri)
            + "&grant_type=authorization_code";
        HttpRequest request = HttpRequest.newBuilder(URI.create(TOKEN_URL))
            .timeout(Duration.ofSeconds(10))
            .header("Content-Type", "application/x-www-form-urlencoded")
            .POST(HttpRequest.BodyPublishers.ofString(form))
            .build();
        HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() != 200) throw new IllegalArgumentException("Google code exchange failed");
        return verifyIdToken(objectMapper.readTree(response.body()).path("id_token").asText());
    }

    /**
     * Checks an ID token with Google and returns its account, or throws if the token is
     * invalid, was issued for another app, or belongs to an unverified email address.
     */
    public GoogleIdentity verifyIdToken(String idToken) throws IOException, InterruptedException {
        HttpRequest request = HttpRequest.newBuilder(URI.create(TOKEN_INFO_URL + encode(idToken)))
            .timeout(Duration.ofSeconds(10))
            .GET()
            .build();
        HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() != 200) throw new IllegalArgumentException("Invalid Google token");
        JsonNode token = objectMapper.readTree(response.body());
        if (!clientId.equals(token.path("aud").asText()) || !"true".equals(token.path("email_verified").asText())) {
            throw new IllegalArgumentException("Google token was not issued for this app");
        }
        return new GoogleIdentity(token.path("email").asText(), token.path("name").asText("Google user"));
    }

    private static String encode(String value) {
        return URLEncoder.encode(value == null ? "" : value, StandardCharsets.UTF_8);
    }
}
