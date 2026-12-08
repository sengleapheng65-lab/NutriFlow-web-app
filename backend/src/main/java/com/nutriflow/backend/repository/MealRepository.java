package com.nutriflow.backend.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import com.nutriflow.backend.model.Meal;
import java.util.List;

// Spring creates the database code for us
// (save, findAll, deleteById, ...)
public interface MealRepository extends JpaRepository<Meal, Long> {
    List<Meal> findAllByUserEmailIgnoreCase(String email);
    List<Meal> findAllByUserIdOrderByCreatedAtDesc(Long userId);
    long countByUserId(Long userId);
    void deleteAllByUserId(Long userId);

    /** Meal list without the photo column, for screens that only need names and macros. */
    @Query("select new com.nutriflow.backend.model.Meal(m.id, m.name, m.calories, m.protein, m.carbs, m.fat, m.createdAt) "
        + "from Meal m where lower(m.user.email) = lower(:email)")
    List<Meal> findSummariesByUserEmail(@Param("email") String email);

    /** Deletes all of a user's meals in one statement. */
    @Modifying
    @Transactional
    @Query("delete from Meal m where m.user.id = :userId")
    int deleteAllOwnedBy(@Param("userId") Long userId);
}
