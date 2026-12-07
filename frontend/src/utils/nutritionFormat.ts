/** Format animated nutrition totals without losing their decimal precision. */
export function formatNutritionTotal(value: number) {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}
