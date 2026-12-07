import { useEffect, useMemo, useState } from "react";

import MacroIcon from "../components/MacroIcon";
import type { Meal } from "../types/Meal";
import { formatCalories, formatNutritionTotal } from "../utils/nutritionFormat";
import { deleteMealPlanEntry, getMealPlan, updateMealPlanEntry, type MealPlanEntry } from "../services/mealPlanApi";
import {
  deleteMeal as deleteMealFromApi,
  getMeals,
  updateMeal as updateMealFromApi,
  type MealUpdate,
} from "../services/mealApi";

import "../styles/History.css";

type SortOption = "newest" | "oldest" | "highest-calories" | "lowest-calories";
type HistoryMeal = Meal & {
  source: "saved" | "planned";
  planEntryId?: number;
  planDate?: string;
  mealType?: string;
  servings?: number;
};

// Convert a meal timestamp into a number for sorting
function getMealTime(meal: Meal) {
  const time = new Date(meal.createdAt).getTime();

  // Put meals with invalid dates at the end
  return Number.isNaN(time) ? 0 : time;
}

// Format the saved timestamp for display
function formatMealDate(createdAt?: string | null) {
  if (!createdAt) {
    return "Date unavailable";
  }

  const date = new Date(createdAt);

  if (Number.isNaN(date.getTime())) {
    return "Date unavailable";
  }

  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function getHistoryDateKey(createdAt?: string | Date | null) {
  if (!createdAt) return "unknown-date";

  const date = createdAt instanceof Date ? createdAt : new Date(createdAt);
  if (Number.isNaN(date.getTime())) return "unknown-date";

  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function formatHistoryDateHeading(dateKey: string) {
  if (dateKey === "unknown-date") return "Date unavailable";

  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  const todayKey = getHistoryDateKey(today);
  const yesterdayKey = getHistoryDateKey(yesterday);

  if (dateKey === todayKey) return "Today";
  if (dateKey === yesterdayKey) return "Yesterday";

  return date.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function useCountUp(target: number, duration = 900) {
  const [value, setValue] = useState(0);

  useEffect(() => {
    let animationFrame = 0;
    const startedAt = performance.now();

    const animate = (now: number) => {
      const progress = Math.min((now - startedAt) / duration, 1);
      const easedProgress = 1 - Math.pow(1 - progress, 3);

      setValue(target * easedProgress);

      if (progress < 1) {
        animationFrame = window.requestAnimationFrame(animate);
      }
    };

    animationFrame = window.requestAnimationFrame(animate);

    return () => window.cancelAnimationFrame(animationFrame);
  }, [target, duration]);

  return value;
}

function History() {
  // Meals returned by Spring Boot
  const [meals, setMeals] = useState<HistoryMeal[]>([]);

  // Search, sorting and request states
  const [search, setSearch] = useState("");
  const [selectedDate, setSelectedDate] = useState("");
  const [sortOption, setSortOption] = useState<SortOption>("newest");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [editingMealId, setEditingMealId] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState<MealUpdate | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Load meals when the page opens
  useEffect(() => {
    async function loadMeals() {
      try {
        setError("");

        const [backendMeals, mealPlan] = await Promise.all([getMeals(), getMealPlan()]);
        const eatenPlannedMeals: HistoryMeal[] = mealPlan.plan.flatMap((day) =>
          day.entries
            .filter((entry: MealPlanEntry) => entry.eaten)
            .map((entry) => ({
              id: -entry.id,
              name: entry.name,
              calories: entry.calories * entry.servings,
              protein: entry.protein * entry.servings,
              carbs: entry.carbs * entry.servings,
              fat: entry.fat * entry.servings,
              createdAt: `${entry.date}T12:00:00`,
              photo: entry.photo,
              source: "planned" as const,
              planEntryId: entry.id,
              planDate: entry.date,
              mealType: entry.mealType,
              servings: entry.servings,
            })),
        );
        setMeals([
          ...backendMeals.map((meal) => ({ ...meal, source: "saved" as const })),
          ...eatenPlannedMeals,
        ]);
      } catch {
        setError(
          "Could not load your meal history. Make sure the backend is running.",
        );
      } finally {
        setIsLoading(false);
      }
    }

    void loadMeals();
  }, []);

  // Search and sort meals
  const displayedMeals = useMemo(() => {
    const filteredMeals = meals.filter((meal) =>
      meal.name.toLowerCase().includes(search.trim().toLowerCase()) &&
      (!selectedDate || getHistoryDateKey(meal.createdAt) === selectedDate),
    );

    return [...filteredMeals].sort((firstMeal, secondMeal) => {
      switch (sortOption) {
        case "oldest":
          return getMealTime(firstMeal) - getMealTime(secondMeal);

        case "highest-calories":
          return secondMeal.calories - firstMeal.calories;

        case "lowest-calories":
          return firstMeal.calories - secondMeal.calories;

        case "newest":
        default:
          return getMealTime(secondMeal) - getMealTime(firstMeal);
      }
    });
  }, [meals, search, selectedDate, sortOption]);

  const groupedMeals = useMemo(() => {
    const groups = new Map<string, HistoryMeal[]>();

    displayedMeals.forEach((meal) => {
      const dateKey = getHistoryDateKey(meal.createdAt);
      const existingMeals = groups.get(dateKey) || [];
      groups.set(dateKey, [...existingMeals, meal]);
    });

    return Array.from(groups, ([dateKey, groupMeals]) => ({
      dateKey,
      meals: groupMeals,
    }));
  }, [displayedMeals]);

  // Calculate history totals
  const totalCalories = meals.reduce((total, meal) => total + meal.calories, 0);

  const totalProtein = meals.reduce((total, meal) => total + meal.protein, 0);

  const totalCarbs = meals.reduce(
    (total, meal) => total + (meal.carbs ?? 0),
    0,
  );

  const totalFat = meals.reduce((total, meal) => total + meal.fat, 0);

  const animatedTotalCalories = useCountUp(totalCalories);
  const animatedTotalProtein = useCountUp(totalProtein);
  const animatedTotalCarbs = useCountUp(totalCarbs);
  const animatedTotalFat = useCountUp(totalFat);

  // Delete a meal from Spring Boot
  async function handleDeleteMeal(meal: HistoryMeal) {
    if (!window.confirm(`Delete ${meal.name} from your history? This cannot be undone.`)) {
      return;
    }

    try {
      setError("");

      if (meal.source === "planned" && meal.planEntryId) {
        await deleteMealPlanEntry(meal.planEntryId);
      } else {
        await deleteMealFromApi(meal.id);
      }

      setMeals((currentMeals) =>
        currentMeals.filter((currentMeal) => currentMeal.id !== meal.id),
      );
    } catch {
      setError("Could not delete the selected meal.");
    }
  }

  function startEditingMeal(meal: Meal) {
    setError("");
    setEditingMealId(meal.id);
    setEditDraft({
      name: meal.name,
      calories: meal.calories,
      protein: meal.protein,
      carbs: meal.carbs ?? 0,
      fat: meal.fat,
      photo: meal.photo,
    });
  }

  function updateEditingPhoto(file: File | undefined) {
    if (!file || !editDraft) return;

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setEditDraft((currentDraft) => currentDraft ? { ...currentDraft, photo: reader.result as string } : currentDraft);
      }
    };
    reader.readAsDataURL(file);
  }

  function cancelEditingMeal() {
    setEditingMealId(null);
    setEditDraft(null);
  }

  async function saveEditingMeal() {
    if (editingMealId === null || !editDraft || !editDraft.name.trim()) {
      setError("Enter a meal name before saving.");
      return;
    }

    if (Object.values(editDraft).some((value) => typeof value === "number" && (!Number.isFinite(value) || value < 0))) {
      setError("Nutrition values must be zero or greater.");
      return;
    }

    try {
      setError("");
      setIsSaving(true);
      const currentMeal = meals.find((meal) => meal.id === editingMealId);
      if (!currentMeal) throw new Error("Could not find the meal being edited.");

      if (currentMeal.source === "planned" && currentMeal.planEntryId) {
        const servings = currentMeal.servings || 1;
        await updateMealPlanEntry(currentMeal.planEntryId, {
          date: currentMeal.planDate || getHistoryDateKey(currentMeal.createdAt),
          mealType: currentMeal.mealType || "snack",
          name: editDraft.name.trim(),
          calories: editDraft.calories / servings,
          protein: editDraft.protein / servings,
          carbs: editDraft.carbs / servings,
          fat: editDraft.fat / servings,
          servings,
          eaten: true,
          photo: editDraft.photo,
        });
        setMeals((currentMeals) =>
          currentMeals.map((meal) => meal.id === editingMealId ? { ...meal, ...editDraft, name: editDraft.name.trim() } : meal),
        );
        cancelEditingMeal();
        return;
      }

      const updatedMeal = await updateMealFromApi(editingMealId, {
        ...editDraft,
        name: editDraft.name.trim(),
      });
      const savedMeal = { ...updatedMeal, photo: editDraft.photo };
      setMeals((currentMeals) =>
        currentMeals.map((meal) => (meal.id === savedMeal.id ? { ...savedMeal, source: "saved" as const } : meal)),
      );
      cancelEditingMeal();
    } catch {
      setError("Could not save the meal changes.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <main className="history-main">
      {/* Page heading */}
      <header className="history-header">
        <div>
          <p className="history-label">Nutrition records</p>

          <h1>Meal History</h1>

          <p>Review and manage your previously logged meals.</p>
        </div>

        <div className="history-count">
          <i className="bi bi-clock-history" aria-hidden="true" />

          <div>
            <strong>{meals.length}</strong>

            <span>{meals.length === 1 ? "meal" : "meals"} logged</span>
          </div>
        </div>
      </header>

      {/* Error message */}
      {error && (
        <div className="alert alert-danger" role="alert">
          {error}
        </div>
      )}

      {/* Nutrition totals */}
      <section className="history-summary">
        {/* Calories */}
        <article>
          <div className="history-summary-icon calories">
            <i className="bi bi-fire" aria-hidden="true" />
          </div>

          <div>
            <span>Total calories</span>
            <strong>{formatCalories(animatedTotalCalories)} kcal</strong>
          </div>
        </article>

        {/* Protein */}
        <article>
          <div className="history-summary-icon protein">
            <MacroIcon type="protein" />
          </div>

          <div>
            <span>Total protein</span>
            <strong>{formatNutritionTotal(animatedTotalProtein)}g</strong>
          </div>
        </article>

        {/* Carbohydrates */}
        <article>
          <div className="history-summary-icon carbs">
            <MacroIcon type="carbs" />
          </div>

          <div>
            <span>Total carbohydrates</span>
            <strong>{formatNutritionTotal(animatedTotalCarbs)}g</strong>
          </div>
        </article>

        {/* Fat */}
        <article>
          <div className="history-summary-icon fat">
            <MacroIcon type="fat" />
          </div>

          <div>
            <span>Total fat</span>
            <strong>{formatNutritionTotal(animatedTotalFat)}g</strong>
          </div>
        </article>
      </section>

      {/* History list */}
      <section className="history-card">
        <div className="history-card-heading">
          <div>
            <h2>Logged Meals</h2>

            <p>Search, filter by date, or sort your nutrition records.</p>
          </div>

          <div className="history-controls">
            {/* Search */}
            <label className="history-search">
              <i className="bi bi-search" aria-hidden="true" />

              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search meals"
                aria-label="Search meals"
              />
            </label>

            {/* Sort */}
            <select
              value={sortOption}
              onChange={(event) =>
                setSortOption(event.target.value as SortOption)
              }
              aria-label="Sort meals"
            >
              <option value="newest">Newest first</option>

              <option value="oldest">Oldest first</option>

              <option value="highest-calories">Highest calories</option>

              <option value="lowest-calories">Lowest calories</option>
            </select>

            <label className="history-date-filter">
              <i className="bi bi-calendar3" aria-hidden="true" />
              <span className="visually-hidden">Filter meals by date</span>
              <input
                type="date"
                value={selectedDate}
                onChange={(event) => setSelectedDate(event.target.value)}
                onInput={(event) => setSelectedDate(event.currentTarget.value)}
                aria-label="Filter meals by month, day, and year"
              />
              {selectedDate && (
                <button type="button" onClick={() => setSelectedDate("")} aria-label="Clear date filter">
                  <i className="bi bi-x-lg" aria-hidden="true" />
                </button>
              )}
            </label>
          </div>
        </div>

        {/* Loading state */}
        {isLoading && (
          <div className="history-empty">
            <i className="bi bi-arrow-repeat" aria-hidden="true" />

            <h3>Loading history...</h3>
          </div>
        )}

        {/* Empty state */}
        {!isLoading && displayedMeals.length === 0 && (
          <div className="history-empty">
            <i className="bi bi-journal-x" aria-hidden="true" />

            <h3>{search ? "No matching meals" : "No meal history yet"}</h3>

            <p>
              {search
                ? "Try searching for a different meal."
                : "Meals you add will appear here."}
            </p>
          </div>
        )}

        {/* Meal records */}
        {!isLoading && displayedMeals.length > 0 && (
          <div className="history-groups">
            {groupedMeals.map((group) => (
              <section className="history-date-group" key={group.dateKey}>
                <div className="history-date-heading">
                  <div>
                    <i className="bi bi-calendar3" aria-hidden="true" />
                    <h3>{formatHistoryDateHeading(group.dateKey)}</h3>
                  </div>
                  <span>{group.meals.length} {group.meals.length === 1 ? "meal" : "meals"}</span>
                </div>

                <div className="history-list">
                  {group.meals.map((meal) => (
                    <article className={`history-meal${editingMealId === meal.id ? " history-meal-editing" : ""}`} key={meal.id}>
                <div className="history-meal-icon">
                  {(editingMealId === meal.id ? editDraft?.photo : meal.photo) ? (
                    <img src={(editingMealId === meal.id ? editDraft?.photo : meal.photo) || ""} alt={`${meal.name} meal`} />
                  ) : (
                    <i className="bi bi-egg-fried" aria-hidden="true" />
                  )}
                  {editingMealId === meal.id && editDraft && (
                    <label className="history-photo-edit" title="Change meal photo">
                      <i className="bi bi-camera" aria-hidden="true" />
                      <input type="file" accept="image/*" onChange={(event) => updateEditingPhoto(event.target.files?.[0])} aria-label="Change meal photo" />
                    </label>
                  )}
                </div>

                <div className="history-meal-name">
                  {editingMealId === meal.id && editDraft ? (
                    <input
                      className="history-edit-input history-edit-name"
                      value={editDraft.name}
                      onChange={(event) => setEditDraft({ ...editDraft, name: event.target.value })}
                      aria-label="Meal name"
                    />
                  ) : (
                    <h3>{meal.name}</h3>
                  )}

                  {/* Display this meal's saved date */}
                  <span className="history-meal-date">
                    <i className="bi bi-calendar3" aria-hidden="true" />

                    {formatMealDate(meal.createdAt)}
                  </span>
                </div>

                <div className="history-nutrients">
                  {([
                    ["calories", "kcal"],
                    ["protein", "g protein"],
                    ["carbs", "g carbs"],
                    ["fat", "g fat"],
                  ] as const).map(([field, label]) => (
                    <span key={field}>
                      {editingMealId === meal.id && editDraft ? (
                        <input
                          className="history-edit-input"
                          type="number"
                          min="0"
                          step="any"
                          value={editDraft[field]}
                          onChange={(event) => setEditDraft({ ...editDraft, [field]: Number(event.target.value) })}
                          aria-label={`${field} ${label}`}
                        />
                      ) : (
                        <strong>{field === "calories"
                          ? formatCalories(meal.calories)
                          : formatNutritionTotal(field === "carbs" ? meal.carbs ?? 0 : meal[field])}</strong>
                      )}
                      {editingMealId !== meal.id && label}
                    </span>
                  ))}
                </div>

                <div className="history-actions">
                  {meal.source === "planned" && editingMealId !== meal.id && <span className="history-planned-label">From meal plan</span>}
                  {editingMealId === meal.id ? (
                    <>
                      <button className="history-save" type="button" onClick={() => void saveEditingMeal()} disabled={isSaving}>
                        {isSaving ? "Saving…" : "Save"}
                      </button>
                      <button className="history-cancel" type="button" onClick={cancelEditingMeal} disabled={isSaving}>Cancel</button>
                    </>
                  ) : (
                    <button className="history-edit" type="button" onClick={() => startEditingMeal(meal)} aria-label={`Edit ${meal.name}`} title={`Edit ${meal.name}`}>
                      <i className="bi bi-pencil" aria-hidden="true" />
                    </button>
                  )}
                  <button className="history-delete" type="button" onClick={() => void handleDeleteMeal(meal)} aria-label={`Delete ${meal.name}`} title={`Delete ${meal.name}`}>
                    <i className="bi bi-trash3" aria-hidden="true" />
                  </button>
                </div>
                    </article>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}

export default History;
