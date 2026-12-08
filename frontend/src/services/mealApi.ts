import type { Meal } from "../types/Meal";
import { API_URL, apiFetch } from "./apiClient";
import { getUserStorageKey } from "./userStorage";

const MEAL_API_URL = `${API_URL}/meals`;
const FOOD_API_URL = `${API_URL}/foods`;
// Image analysis goes through the Spring Boot API, which checks the session and
// forwards the image to the private vision service.
const VISION_API_URL = `${API_URL}/vision`;
const MEAL_PHOTO_OVERRIDES_KEY = "mealPhotoOverrides";

function readMealPhotoOverrides(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(getUserStorageKey(MEAL_PHOTO_OVERRIDES_KEY)) || "{}");
  } catch {
    return {};
  }
}

function saveMealPhotoOverride(id: number, photo: string | undefined) {
  const overrides = readMealPhotoOverrides();
  if (photo) overrides[String(id)] = photo;
  else delete overrides[String(id)];
  localStorage.setItem(getUserStorageKey(MEAL_PHOTO_OVERRIDES_KEY), JSON.stringify(overrides));
}

// Information entered when creating a meal
type NewMeal = Omit<Meal, "id" | "createdAt">;

export type MealUpdate = Pick<Meal, "name" | "calories" | "protein" | "carbs" | "fat" | "photo">;

export type BarcodeFood = {
  barcode: string;
  name: string;
  brand?: string;
  servingSize?: string;
  nutritionBasis?: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  allergens?: string[];
  vegan?: boolean | null;
  vegetarian?: boolean | null;
  warnings?: string[];
};

export type PhotoNutritionResponse = {
  items: Array<{
    name: string;
    estimated_weight_g: number;
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
  }>;
  total_calories: number;
  detected_allergens?: string[];
  confidence_explanation: string;
};

export type LabelNutritionResponse = {
  product_name: string;
  serving_size: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  nutrition_basis: string;
  confidence_explanation: string;
};

type OpenFoodFactsProduct = {
  product_name?: string;
  brands?: string;
  serving_size?: string;
  nutriments?: Record<string, number | string | undefined>;
};

function numberFromNutriments(
  nutriments: Record<string, number | string | undefined>,
  key: string,
) {
  const value = Number(nutriments[key]);
  return Number.isFinite(value) ? value : undefined;
}

function toBarcodeFood(
  barcode: string,
  product: OpenFoodFactsProduct,
): BarcodeFood | null {
  const nutrients = product.nutriments;

  if (!nutrients) return null;

  const servingValues = {
    calories: numberFromNutriments(nutrients, "energy-kcal_serving"),
    protein: numberFromNutriments(nutrients, "proteins_serving"),
    carbs: numberFromNutriments(nutrients, "carbohydrates_serving"),
    fat: numberFromNutriments(nutrients, "fat_serving"),
  };
  const hasServingValues = Object.values(servingValues).every(
    (value) => value !== undefined,
  );
  const values = hasServingValues
    ? servingValues
    : {
        calories:
          numberFromNutriments(nutrients, "energy-kcal_100g") ??
          numberFromNutriments(nutrients, "energy-kcal"),
        protein: numberFromNutriments(nutrients, "proteins_100g"),
        carbs: numberFromNutriments(nutrients, "carbohydrates_100g"),
        fat: numberFromNutriments(nutrients, "fat_100g"),
      };

  if (Object.values(values).some((value) => value === undefined)) return null;

  return {
    barcode,
    name: product.product_name || "Unknown product",
    brand: product.brands,
    servingSize: product.serving_size,
    nutritionBasis: hasServingValues ? "per serving" : "per 100 g",
    calories: values.calories!,
    protein: values.protein!,
    carbs: values.carbs!,
    fat: values.fat!,
  };
}

export async function getFoodByBarcode(barcode: string): Promise<BarcodeFood> {
  try {
    const response = await fetch(
      `${FOOD_API_URL}/barcode/${encodeURIComponent(barcode)}`,
    );

    if (response.ok) return response.json();
  } catch {
    // A deployed frontend cannot reach a local development backend.
  }

  const response = await fetch(
    `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json`,
  );

  if (!response.ok) throw new Error(`Could not find food. Status: ${response.status}`);

  const data = (await response.json()) as {
    status?: number;
    product?: OpenFoodFactsProduct;
  };
  const food = data.status === 1 && data.product
    ? toBarcodeFood(barcode, data.product)
    : null;

  if (!food) throw new Error("This product has incomplete nutrition data.");

  return food;
}

export async function analyzeMealPhoto(file: File): Promise<PhotoNutritionResponse> {
  const formData = new FormData();
  formData.append("file", file);

  const response = await apiFetch(`${VISION_API_URL}/nutrition`, {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    let detail = "Could not analyze this meal photo.";
    try {
      const errorBody = (await response.json()) as { detail?: string };
      if (errorBody.detail) detail = errorBody.detail;
    } catch {
      // Keep the generic message when the server does not return JSON.
    }
    throw new Error(detail);
  }

  return response.json();
}

export async function analyzeNutritionLabel(
  file: File,
): Promise<LabelNutritionResponse> {
  const formData = new FormData();
  formData.append("file", file);

  const response = await apiFetch(`${VISION_API_URL}/nutrition-label`, {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    let detail = "Could not read the nutrition label.";
    try {
      const errorBody = (await response.json()) as { detail?: string };
      if (errorBody.detail) detail = errorBody.detail;
    } catch {
      // Keep the generic message when the server does not return JSON.
    }
    throw new Error(detail);
  }

  return response.json();
}

// Get every meal from the backend. Pass includePhotos: false when the screen
// only needs names and macros; photos are the bulk of the response.
export async function getMeals({ includePhotos = true }: { includePhotos?: boolean } = {}): Promise<Meal[]> {
  const url = includePhotos ? MEAL_API_URL : `${MEAL_API_URL}?includePhotos=false`;
  const response = await apiFetch(url, {
    credentials: "include",
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error("Could not load meals.");
  }

  const meals = (await response.json()) as Meal[];
  if (!includePhotos) return meals;
  const photoOverrides = readMealPhotoOverrides();
  return meals.map((meal) => ({
    ...meal,
    photo: photoOverrides[String(meal.id)] ?? meal.photo,
  }));
}

// Send a new meal to the backend
export async function createMeal(meal: NewMeal): Promise<Meal> {
  const response = await apiFetch(MEAL_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    credentials: "include",
    body: JSON.stringify(meal),
  });

  if (!response.ok) {
    throw new Error(`Could not save meal. Status: ${response.status}`);
  }

  return response.json();
}

// Update the editable details of an existing meal
export async function updateMeal(id: number, meal: MealUpdate): Promise<Meal> {
  const response = await apiFetch(`${MEAL_API_URL}/${id}`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
    },
    credentials: "include",
    body: JSON.stringify(meal),
  });

  if (!response.ok) {
    throw new Error("Could not update meal.");
  }

  const updatedMeal = (await response.json()) as Meal;
  saveMealPhotoOverride(id, meal.photo);
  return {
    ...updatedMeal,
    photo: meal.photo ?? updatedMeal.photo,
  };
}

// Delete every meal the signed-in user owns, in one request
export async function deleteAllMeals(): Promise<void> {
  const response = await apiFetch(MEAL_API_URL, { method: "DELETE" });
  if (!response.ok) {
    throw new Error("Could not clear your meals.");
  }
  localStorage.removeItem(getUserStorageKey(MEAL_PHOTO_OVERRIDES_KEY));
}

// Delete a meal from the backend
export async function deleteMeal(id: number): Promise<void> {
  const response = await apiFetch(`${MEAL_API_URL}/${id}`, {
    method: "DELETE",
    credentials: "include",
  });

  if (!response.ok) {
    throw new Error("Could not delete meal.");
  }

  saveMealPhotoOverride(id, undefined);
}
