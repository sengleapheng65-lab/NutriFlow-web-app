import { getUserStorageKey } from "../services/userStorage";

/** Helpers for turning photo, label and barcode results into Add Meal form values. */

export const AI_MEAL_NAME_LIMIT = 52;

export function formatNutritionValue(value: number) {
  const numericValue = Number(value);
  return Number.isFinite(numericValue) ? numericValue.toFixed(1) : "0.0";
}

export function createConciseMealName(itemNames: string[]) {
  const names = itemNames.map((name) => name.trim()).filter(Boolean);
  const visibleNames = names.slice(0, 2);
  const remainingCount = names.length - visibleNames.length;
  const summary = `${visibleNames.join(", ")}${
    remainingCount > 0 ? ` +${remainingCount} more` : ""
  }` || "Meal";

  return summary.length > AI_MEAL_NAME_LIMIT
    ? `${summary.slice(0, AI_MEAL_NAME_LIMIT - 1).trimEnd()}…`
    : summary;
}

function readDietaryRestrictions(): string[] {
  try {
    const savedProfile = localStorage.getItem(getUserStorageKey("userProfile"));
    const profile = savedProfile ? JSON.parse(savedProfile) as { dietaryRestrictions?: unknown } : null;
    return Array.isArray(profile?.dietaryRestrictions)
      ? profile.dietaryRestrictions.filter((value): value is string => typeof value === "string")
      : [];
  } catch {
    return [];
  }
}

const meatTerms = [
  "beef", "steak", "hamburger", "burger", "牛肉", "chicken", "poultry", "turkey",
  "duck", "pork", "bacon", "ham", "sausage", "salami", "pepperoni", "lamb",
  "goat", "venison", "meat", "fish", "salmon", "tuna", "cod", "shrimp", "prawn",
  "crab", "lobster", "shellfish", "seafood", "anchovy", "sardine", "gelatin",
];

const animalProductTerms = [
  ...meatTerms,
  "egg", "eggs", "omelet", "omelette", "milk", "cheese", "butter", "cream", "yogurt",
  "yoghurt", "ice cream", "whey", "casein", "honey",
];

function findDetectedTerm(name: string, terms: string[]) {
  const normalizedName = name.toLowerCase();
  return terms.find((term) => normalizedName.includes(term));
}

/** Warnings for detected allergens and foods that conflict with the user's saved diet. */
export function createPhotoWarnings(
  detectedAllergens: string[] | undefined,
  detectedItems: Array<{ name: string }> = [],
  restrictions: string[] = readDietaryRestrictions(),
): string[] {
  const warnings = (detectedAllergens || [])
    .filter((allergen) => restrictions.includes(allergen))
    .map((allergen) => `Contains ${allergen.replace("-", " ")}`);

  const detectedNames = detectedItems.map((item) => item.name).filter(Boolean);
  if (restrictions.includes("vegetarian")) {
    const meat = detectedNames
      .map((name) => findDetectedTerm(name, meatTerms))
      .find(Boolean);
    if (meat) warnings.push(`Not vegetarian: ${meat}`);
  }
  if (restrictions.includes("vegan")) {
    const animalProduct = detectedNames
      .map((name) => findDetectedTerm(name, animalProductTerms))
      .find(Boolean);
    if (animalProduct) warnings.push(`Not vegan: ${animalProduct}`);
  }

  return [...new Set(warnings)];
}

function readFileAsDataUrl(file: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === "string"
        ? resolve(reader.result)
        : reject(new Error("Could not read the selected photo."));
    reader.onerror = () => reject(new Error("Could not read the selected photo."));
    reader.readAsDataURL(file);
  });
}

/** Longest side, in pixels, of a meal photo stored with a meal. */
export const STORED_PHOTO_MAX_SIDE = 1024;
const STORED_PHOTO_QUALITY = 0.8;

/** Size that fits inside a maxSide square while keeping the aspect ratio. Never upscales. */
export function fitWithin(width: number, height: number, maxSide: number) {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/**
 * Reads a photo for saving with a meal, shrunk to at most 1024 px on its longest side
 * and re-encoded as JPEG. Phone photos are often 3 to 5 MB; this keeps stored photos
 * around 100 to 200 KB so meal lists load quickly. Falls back to the original file
 * if the browser cannot decode it.
 */
export async function readPhotoForStorage(file: File): Promise<string> {
  try {
    const bitmap = await createImageBitmap(file);
    try {
      const { width, height } = fitWithin(bitmap.width, bitmap.height, STORED_PHOTO_MAX_SIDE);
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Canvas is unavailable.");
      context.drawImage(bitmap, 0, 0, width, height);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", STORED_PHOTO_QUALITY),
      );
      if (!blob) throw new Error("Could not encode the photo.");
      // Keep the original when it is already smaller (for example a small PNG icon).
      return readFileAsDataUrl(blob.size < file.size ? blob : file);
    } finally {
      bitmap.close();
    }
  } catch {
    return readFileAsDataUrl(file);
  }
}
