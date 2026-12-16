package com.nutriflow.backend.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import com.fasterxml.jackson.databind.ObjectMapper;

/** End-to-end checks for CSRF protection, session rotation, and the vision proxy's access rules. */
@SpringBootTest
@AutoConfigureMockMvc
class SecurityHardeningTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper objectMapper;

    private String csrfToken(MockHttpSession session) throws Exception {
        MvcResult result = mvc.perform(get("/api/auth/csrf").session(session)).andExpect(status().isOk()).andReturn();
        Map<?, ?> body = objectMapper.readValue(result.getResponse().getContentAsString(), Map.class);
        assertThat(body.get("headerName")).isEqualTo("X-CSRF-TOKEN");
        return (String) body.get("token");
    }

    private String json(Object value) throws Exception {
        return objectMapper.writeValueAsString(value);
    }

    @Test
    void stateChangingRequestsWithoutACsrfTokenAreRejected() throws Exception {
        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                .content(json(Map.of("fullName", "No Token", "email", "no-token@example.com", "password", "password123"))))
            .andExpect(status().isForbidden());
    }

    @Test
    void loginWithTheCsrfTokenSucceedsAndRotatesTheSessionId() throws Exception {
        MockHttpSession session = new MockHttpSession();
        String token = csrfToken(session);
        mvc.perform(post("/api/auth/register").session(session).header("X-CSRF-TOKEN", token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json(Map.of("fullName", "Csrf User", "email", "csrf-user@example.com", "password", "password123"))))
            .andExpect(status().isOk());

        String sessionIdBeforeLogin = session.getId();
        MvcResult login = mvc.perform(post("/api/auth/login").session(session).header("X-CSRF-TOKEN", token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json(Map.of("email", "csrf-user@example.com", "password", "password123"))))
            .andExpect(status().isOk())
            .andReturn();

        MockHttpServletRequest request = login.getRequest();
        assertThat(request.getSession(false)).isNotNull();
        assertThat(request.getSession(false).getId()).isNotEqualTo(sessionIdBeforeLogin);

        // The pre-login token is discarded, so it cannot be replayed against the new session.
        MockHttpSession signedIn = (MockHttpSession) request.getSession(false);
        mvc.perform(post("/api/auth/logout").session(signedIn).header("X-CSRF-TOKEN", token))
            .andExpect(status().isForbidden());
        mvc.perform(post("/api/auth/logout").session(signedIn).header("X-CSRF-TOKEN", csrfToken(signedIn)))
            .andExpect(status().isOk());
    }

    @Test
    void visionProxyRequiresASignedInUser() throws Exception {
        MockHttpSession session = new MockHttpSession();
        String token = csrfToken(session);
        MockMultipartFile image = new MockMultipartFile("file", "meal.png", "image/png", new byte[] {1, 2, 3});

        int statusCode = mvc.perform(multipart("/api/vision/nutrition").file(image).session(session)
                .header("X-CSRF-TOKEN", token))
            .andReturn().getResponse().getStatus();
        assertThat(statusCode).isIn(401, 403);
    }
}
