package com.nutriflow.backend.model;
import java.time.Instant;

import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import jakarta.persistence.Lob;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.JoinColumn;
import com.fasterxml.jackson.annotation.JsonIgnore;

// @Entity makes this class a table in MySQL (table name: meal)
@Entity
@Table(indexes = @Index(name = "idx_meal_user_created", columnList = "user_id, created_at"))
public class Meal {

    // MySQL creates the ID automatically (1, 2, 3, ...)
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    private String name;
    private int calories;
    private double protein;
    private double fat;
    private double carbs;
    private Instant createdAt;
    @Lob
    private String photo;

    @ManyToOne
    @JoinColumn(name = "user_id")
    private User user;

    // Photo-free summary used by MealRepository.findSummariesByUserEmail
    public Meal(Long id, String name, int calories, double protein, double carbs, double fat, Instant createdAt) {
        this(id, name, calories, protein, carbs, fat);
        this.createdAt = createdAt;
    }

    // Empty constructor required for converting JSON into a Meal
    public Meal() {
    }

    // Constructor for creating a complete meal
    public Meal(
        Long id,
        String name,
        int calories,
        double protein,
        double carbs,
        double fat
    ) {
        this.id = id;
        this.name = name;
        this.calories = calories;
        this.protein = protein;
        this.carbs = carbs;
        this.fat = fat;
    }

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public int getCalories() {
        return calories;
    }

    public void setCalories(int calories) {
        this.calories = calories;
    }

    public double getProtein() {
        return protein;
    }

    public void setProtein(double protein) {
        this.protein = protein;
    }

    public double getCarbs() {
        return carbs;
    }

    public void setCarbs(double carbs) {
        this.carbs = carbs;
    }

    public double getFat() {
        return fat;
    }

    public void setFat(double fat) {
        this.fat = fat;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
    }

    public String getPhoto() {
        return photo;
    }

    public void setPhoto(String photo) {
        this.photo = photo;
    }

    @JsonIgnore
    public User getUser() {
        return user;
    }

    public void setUser(User user) {
        this.user = user;
    }
}
