package com.nutriflow.backend.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

import java.time.LocalDate;
import java.util.Optional;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.web.server.ResponseStatusException;

import com.nutriflow.backend.model.MealPlanEntry;
import com.nutriflow.backend.model.User;
import com.nutriflow.backend.repository.MealPlanEntryRepository;
import com.nutriflow.backend.repository.MealRepository;

@ExtendWith(MockitoExtension.class)
class MealPlanServiceTest {
    @Mock MealPlanEntryRepository entries;
    @Mock MealRepository meals;

    @Test
    void createsAValidManualPlanEntry() {
        MealPlanService service = new MealPlanService(entries, meals, "UTC");
        User user = new User("Test User", "test@example.com", "hash");
        LocalDate date = LocalDate.of(2026, 12, 5);
        when(entries.countByUserIdAndPlanDate(any(), eq(date))).thenReturn(0L);
        when(entries.save(any(MealPlanEntry.class))).thenAnswer(invocation -> invocation.getArgument(0));

        MealPlanService.EntryDraft draft = new MealPlanService.EntryDraft(
                date.toString(), "breakfast", null, "Chicken Bowl", 450.0,
                35.0, 40.0, 12.0, 1.0, null, null, false, "photo-data");

        MealPlanEntry result = service.create(user, new MealPlanService.PlanWindow(date, date.plusDays(13)), draft);

        assertThat(result.getName()).isEqualTo("Chicken Bowl");
        assertThat(result.getCalories()).isEqualTo(450);
        assertThat(result.getPhoto()).isEqualTo("photo-data");
        assertThat(result.isEaten()).isFalse();
        verify(entries).save(result);
    }

    @Test
    void updatesTheEatenStateOfAnOwnedEntry() {
        MealPlanService service = new MealPlanService(entries, meals, "UTC");
        User user = new User("Test User", "test@example.com", "hash");
        LocalDate date = LocalDate.of(2026, 12, 5);
        MealPlanEntry entry = new MealPlanEntry(user, date, "lunch");
        when(entries.findByIdAndUserId(9L, user.getId())).thenReturn(Optional.of(entry));
        when(entries.save(any(MealPlanEntry.class))).thenAnswer(invocation -> invocation.getArgument(0));

        MealPlanService.EntryDraft draft = new MealPlanService.EntryDraft(
                date.toString(), "lunch", null, null, null, null, null, null, null,
                null, null, true, null);

        MealPlanEntry result = service.update(user, 9L, new MealPlanService.PlanWindow(date, date.plusDays(13)), draft);

        assertThat(result.isEaten()).isTrue();
        verify(entries).save(entry);
    }

    @Test
    void rejectsDatesOutsideTheFourteenDayWindow() {
        MealPlanService service = new MealPlanService(entries, meals, "UTC");
        LocalDate start = LocalDate.of(2026, 12, 5);

        assertThatThrownBy(() -> service.window("Not/A-Timezone"))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("Unknown time zone");
        assertThat(new MealPlanService.PlanWindow(start, start.plusDays(13)).days()).hasSize(14);
    }
}
