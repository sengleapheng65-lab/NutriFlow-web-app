package com.nutriflow.backend.controller;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.security.core.Authentication;
import org.springframework.web.server.ResponseStatusException;

import com.nutriflow.backend.model.Meal;
import com.nutriflow.backend.repository.MealRepository;
import com.nutriflow.backend.repository.UserRepository;

@RestController
@RequestMapping("/api/meals")
public class MealController {

    // Meals are now saved in MySQL
    private final MealRepository mealRepository;
    private final UserRepository userRepository;

    public MealController(MealRepository mealRepository, UserRepository userRepository) {
        this.mealRepository = mealRepository;
        this.userRepository = userRepository;
    }

    // GET /api/meals (add ?includePhotos=false to skip the stored photos)
    @GetMapping
    public List<Meal> getMeals(
        @RequestParam(defaultValue = "true") boolean includePhotos,
        Authentication authentication
    ) {
        return includePhotos
            ? mealRepository.findAllByUserEmailIgnoreCase(authentication.getName())
            : mealRepository.findSummariesByUserEmail(authentication.getName());
    }

    // DELETE /api/meals removes every meal the signed-in user owns
    @DeleteMapping
    public Map<String, Integer> deleteAllMeals(Authentication authentication) {
        var user = userRepository.findByEmailIgnoreCase(authentication.getName()).orElseThrow();
        return Map.of("deleted", mealRepository.deleteAllOwnedBy(user.getId()));
    }

    // POST /api/meals
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public Meal addMeal(@RequestBody Meal meal, Authentication authentication) {
        // Let MySQL create the ID
        meal.setId(null);

        // Give this meal its own creation timestamp
        meal.setCreatedAt(Instant.now());
        meal.setUser(userRepository.findByEmailIgnoreCase(authentication.getName()).orElseThrow());

        // Save the meal
        return mealRepository.save(meal);
    }

    // PUT /api/meals/{id}
    @PutMapping("/{id}")
    public Meal updateMeal(@PathVariable Long id, @RequestBody Meal updates, Authentication authentication) {
        Meal meal = findOwnedMeal(id, authentication);

        // Keep ownership, ID, and timestamp unchanged.
        meal.setName(updates.getName());
        meal.setCalories(updates.getCalories());
        meal.setProtein(updates.getProtein());
        meal.setCarbs(updates.getCarbs());
        meal.setFat(updates.getFat());
        meal.setPhoto(updates.getPhoto());
        return mealRepository.save(meal);
    }

    // DELETE /api/meals/{id}
    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteMeal(@PathVariable Long id, Authentication authentication) {
        mealRepository.delete(findOwnedMeal(id, authentication));
    }

    /** Loads a meal the signed-in user owns. Missing and other users' meals both return 404. */
    private Meal findOwnedMeal(Long id, Authentication authentication) {
        return mealRepository.findById(id)
            .filter(meal -> meal.getUser() != null
                && meal.getUser().getEmail().equalsIgnoreCase(authentication.getName()))
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Meal not found."));
    }
}
