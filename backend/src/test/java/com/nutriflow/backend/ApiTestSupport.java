package com.nutriflow.backend;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.Map;

import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import com.fasterxml.jackson.databind.ObjectMapper;

/** Small helpers for MockMvc tests that go through the real session, CSRF and login flow. */
public final class ApiTestSupport {
    private final MockMvc mvc;
    private final ObjectMapper objectMapper;

    public ApiTestSupport(MockMvc mvc, ObjectMapper objectMapper) {
        this.mvc = mvc;
        this.objectMapper = objectMapper;
    }

    public String json(Object value) throws Exception {
        return objectMapper.writeValueAsString(value);
    }

    public <T> T read(MvcResult result, Class<T> type) throws Exception {
        return objectMapper.readValue(result.getResponse().getContentAsString(), type);
    }

    public String csrfToken(MockHttpSession session) throws Exception {
        MvcResult result = mvc.perform(get("/api/auth/csrf").session(session)).andExpect(status().isOk()).andReturn();
        return (String) read(result, Map.class).get("token");
    }

    /** Adds the session and a valid CSRF token to a state-changing request. */
    public MockHttpServletRequestBuilder withCsrf(MockHttpServletRequestBuilder request, MockHttpSession session) throws Exception {
        return request.session(session).header("X-CSRF-TOKEN", csrfToken(session));
    }

    public void register(String email, String password) throws Exception {
        MockHttpSession session = new MockHttpSession();
        mvc.perform(withCsrf(post("/api/auth/register"), session)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json(Map.of("fullName", "Test User", "email", email, "password", password))))
            .andExpect(status().isOk());
    }

    /** Signs in and returns the signed-in session. */
    public MockHttpSession login(String email, String password) throws Exception {
        MockHttpSession session = new MockHttpSession();
        MvcResult result = mvc.perform(withCsrf(post("/api/auth/login"), session)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json(Map.of("email", email, "password", password))))
            .andExpect(status().isOk())
            .andReturn();
        return (MockHttpSession) result.getRequest().getSession(false);
    }

    public MockHttpSession registerAndLogin(String email) throws Exception {
        register(email, "password123");
        return login(email, "password123");
    }
}
