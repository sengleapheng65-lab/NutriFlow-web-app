/** Format animated nutrition totals without losing their decimal precision. */
export function formatNutritionTotal(value: number) {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

/** Calories are conventionally displayed as whole kcal values. */
export function formatCalories(value: number) {
  return Math.round(value).toLocaleString("en-US");
}

/** Format nutrition values for number inputs, which cannot contain grouping commas. */
export function formatNutritionInput(value: number) {
  return Number.isFinite(value) ? value.toFixed(1) : "0.0";
}
