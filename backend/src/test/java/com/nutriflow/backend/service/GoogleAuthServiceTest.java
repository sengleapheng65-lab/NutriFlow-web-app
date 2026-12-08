package com.nutriflow.backend.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.net.http.HttpClient;
import java.net.http.HttpResponse;

import org.junit.jupiter.api.Test;

import com.fasterxml.jackson.databind.ObjectMapper;

class GoogleAuthServiceTest {
    private final HttpClient httpClient = mock(HttpClient.class);
    private final GoogleAuthService service =
        new GoogleAuthService(httpClient, new ObjectMapper(), "my-client-id", "secret");

    @SuppressWarnings("unchecked")
    private void googleReplies(int status, String body) throws Exception {
        HttpResponse<String> response = mock(HttpResponse.class);
        when(response.statusCode()).thenReturn(status);
        when(response.body()).thenReturn(body);
        when(httpClient.send(any(), any(HttpResponse.BodyHandler.class))).thenReturn((HttpResponse) response);
    }

    @Test
    void acceptsATokenIssuedForThisAppWithAVerifiedEmail() throws Exception {
        googleReplies(200, "{\"aud\":\"my-client-id\",\"email_verified\":\"true\",\"email\":\"a@example.com\",\"name\":\"Ann\"}");

        assertThat(service.verifyIdToken("token"))
            .isEqualTo(new GoogleAuthService.GoogleIdentity("a@example.com", "Ann"));
    }

    @Test
    void rejectsATokenIssuedForAnotherApp() throws Exception {
        googleReplies(200, "{\"aud\":\"someone-else\",\"email_verified\":\"true\",\"email\":\"a@example.com\"}");

        assertThatThrownBy(() -> service.verifyIdToken("token")).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void rejectsAnUnverifiedEmail() throws Exception {
        googleReplies(200, "{\"aud\":\"my-client-id\",\"email_verified\":\"false\",\"email\":\"a@example.com\"}");

        assertThatThrownBy(() -> service.verifyIdToken("token")).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void rejectsATokenGoogleDoesNotRecognise() throws Exception {
        googleReplies(400, "{\"error\":\"invalid_token\"}");

        assertThatThrownBy(() -> service.verifyIdToken("token")).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void reportsWhichFlowsAreConfigured() {
        assertThat(service.supportsCodeFlow()).isTrue();
        GoogleAuthService noSecret = new GoogleAuthService(httpClient, new ObjectMapper(), "id", "");
        assertThat(noSecret.isConfigured()).isTrue();
        assertThat(noSecret.supportsCodeFlow()).isFalse();
    }
}
