import { describe, expect, it } from "vitest";

import { createConciseMealName, createPhotoWarnings, fitWithin, formatNutritionValue } from "./mealPhoto";

describe("createConciseMealName", () => {
  it("names the first two foods and counts the rest", () => {
    expect(createConciseMealName(["Rice", "Chicken", "Broccoli", "Sauce"])).toBe("Rice, Chicken +2 more");
  });

  it("falls back to Meal and trims long names", () => {
    expect(createConciseMealName([" ", ""])).toBe("Meal");
    const name = createConciseMealName(["A very long food name that keeps going", "and another long one"]);
    expect(name.length).toBeLessThanOrEqual(52);
    expect(name.endsWith("…")).toBe(true);
  });
});

describe("createPhotoWarnings", () => {
  it("flags allergens the user avoids", () => {
    expect(createPhotoWarnings(["eggs", "milk"], [], ["eggs"])).toEqual(["Contains eggs"]);
  });

  it("flags meat for vegetarians and animal products for vegans", () => {
    const items = [{ name: "Grilled chicken" }, { name: "Cheese sauce" }];
    expect(createPhotoWarnings([], items, ["vegetarian"])).toEqual(["Not vegetarian: chicken"]);
    expect(createPhotoWarnings([], [{ name: "Cheese sauce" }], ["vegan"])).toEqual(["Not vegan: cheese"]);
  });

  it("returns nothing when the user has no restrictions", () => {
    expect(createPhotoWarnings(["eggs"], [{ name: "Beef" }], [])).toEqual([]);
  });
});

describe("fitWithin", () => {
  it("shrinks the longest side and keeps the aspect ratio", () => {
    expect(fitWithin(4032, 3024, 1024)).toEqual({ width: 1024, height: 768 });
    expect(fitWithin(3024, 4032, 1024)).toEqual({ width: 768, height: 1024 });
  });

  it("never upscales small images", () => {
    expect(fitWithin(640, 480, 1024)).toEqual({ width: 640, height: 480 });
  });
});

describe("formatNutritionValue", () => {
  it("rounds to one decimal and handles bad input", () => {
    expect(formatNutritionValue(12.345)).toBe("12.3");
    expect(formatNutritionValue(Number.NaN)).toBe("0.0");
  });
});
