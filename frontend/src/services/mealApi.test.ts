import { afterEach, describe, expect, it, vi } from "vitest";

import { getMeals, updateMeal } from "./mealApi";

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
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(updatedMeal), { status: 200 })));

    await expect(updateMeal(7, { ...updatedMeal })).resolves.toEqual(updatedMeal);
    const [, request] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(request.body).toContain('"photo":"data:image/png;base64,new"');
  });
});
