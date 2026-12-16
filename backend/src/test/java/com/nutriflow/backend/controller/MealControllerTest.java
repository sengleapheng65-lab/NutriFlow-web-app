package com.nutriflow.backend.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.nutriflow.backend.ApiTestSupport;

/** Meal endpoints: users only ever see and change their own meals. */
@SpringBootTest
@AutoConfigureMockMvc
class MealControllerTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper objectMapper;
    ApiTestSupport api;

    private static final Map<String, Object> MEAL = Map.of(
        "name", "Chicken Bowl", "calories", 450, "protein", 35, "carbs", 40, "fat", 12,
        "photo", "data:image/jpeg;base64,AAAA");

    @BeforeEach
    void setUp() {
        api = new ApiTestSupport(mvc, objectMapper);
    }

    private long createMeal(MockHttpSession session) throws Exception {
        var result = mvc.perform(api.withCsrf(post("/api/meals"), session)
                .contentType(MediaType.APPLICATION_JSON).content(api.json(MEAL)))
            .andExpect(status().isCreated())
            .andReturn();
        return ((Number) api.read(result, Map.class).get("id")).longValue();
    }

    private List<?> listMeals(MockHttpSession session, String query) throws Exception {
        var result = mvc.perform(get("/api/meals" + query).session(session)).andExpect(status().isOk()).andReturn();
        return api.read(result, List.class);
    }

    @Test
    void anotherUserCannotSeeChangeOrDeleteYourMeal() throws Exception {
        MockHttpSession owner = api.registerAndLogin("owner@example.com");
        MockHttpSession other = api.registerAndLogin("other@example.com");
        long mealId = createMeal(owner);

        assertThat(listMeals(other, "")).isEmpty();
        mvc.perform(api.withCsrf(put("/api/meals/" + mealId), other)
                .contentType(MediaType.APPLICATION_JSON).content(api.json(Map.of("name", "Hijacked"))))
            .andExpect(status().isNotFound());
        mvc.perform(api.withCsrf(delete("/api/meals/" + mealId), other))
            .andExpect(status().isNotFound());
        mvc.perform(api.withCsrf(delete("/api/meals"), other))
            .andExpect(status().isOk());

        List<?> ownerMeals = listMeals(owner, "");
        assertThat(ownerMeals).hasSize(1);
        assertThat(((Map<?, ?>) ownerMeals.get(0)).get("name")).isEqualTo("Chicken Bowl");
    }

    @Test
    void missingMealReturns404() throws Exception {
        MockHttpSession session = api.registerAndLogin("missing@example.com");
        mvc.perform(api.withCsrf(delete("/api/meals/999999"), session))
            .andExpect(status().isNotFound());
    }

    @Test
    void listingWithoutPhotosLeavesThemOut() throws Exception {
        MockHttpSession session = api.registerAndLogin("summary@example.com");
        createMeal(session);

        Map<?, ?> withPhoto = (Map<?, ?>) listMeals(session, "").get(0);
        Map<?, ?> summary = (Map<?, ?>) listMeals(session, "?includePhotos=false").get(0);

        assertThat(withPhoto.get("photo")).isEqualTo("data:image/jpeg;base64,AAAA");
        assertThat(summary.get("photo")).isNull();
        assertThat(summary.get("name")).isEqualTo("Chicken Bowl");
        assertThat(summary.get("createdAt")).isNotNull();
    }

    @Test
    void deleteAllRemovesOnlyYourMeals() throws Exception {
        MockHttpSession first = api.registerAndLogin("first@example.com");
        MockHttpSession second = api.registerAndLogin("second@example.com");
        createMeal(first);
        createMeal(first);
        createMeal(second);

        var result = mvc.perform(api.withCsrf(delete("/api/meals"), first)).andExpect(status().isOk()).andReturn();

        assertThat(api.read(result, Map.class).get("deleted")).isEqualTo(2);
        assertThat(listMeals(first, "")).isEmpty();
        assertThat(listMeals(second, "")).hasSize(1);
    }
}
