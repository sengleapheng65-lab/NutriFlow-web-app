import { afterEach, describe, expect, it, vi } from "vitest";

import { clearCsrfToken } from "./apiClient";
import { getMeals, updateMeal } from "./mealApi";
import { apiCalls, stubApiFetch } from "./testFetch";

const meal = {
  id: 7,
  name: "Chicken Bowl",
  calories: 450,
  protein: 35,
  carbs: 40,
  fat: 12,
  createdAt: "2026-12-05T12:00:00Z",
  photo: "data:image/png;base64,old",
};

afterEach(() => {
  vi.restoreAllMocks();
  clearCsrfToken();
  localStorage.clear();
});

describe("meal API", () => {
  it("loads meals without using a stale browser cache", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify([meal]), { status: 200 })));

    await expect(getMeals()).resolves.toEqual([meal]);
    expect(fetch).toHaveBeenCalledWith("/api/meals", { credentials: "include", cache: "no-store" });
  });

  it("updates a meal and sends its photo", async () => {
    const updatedMeal = { ...meal, photo: "data:image/png;base64,new" };
    const mock = stubApiFetch(() => new Response(JSON.stringify(updatedMeal), { status: 200 }));

    await expect(updateMeal(7, { ...updatedMeal })).resolves.toEqual(updatedMeal);
    const [url, request] = apiCalls(mock)[0];
    expect(url).toBe("/api/meals/7");
    expect(request?.body).toContain('"photo":"data:image/png;base64,new"');
    expect(new Headers(request?.headers).get("X-CSRF-TOKEN")).toBe("test-token");
  });
});
