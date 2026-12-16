import { afterEach, describe, expect, it, vi } from "vitest";

import { clearCsrfToken } from "./apiClient";
import { changePassword } from "./authApi";
import { stubApiFetch } from "./testFetch";

afterEach(() => {
  vi.restoreAllMocks();
  clearCsrfToken();
});

describe("changePassword", () => {
  it("posts the current and new password to the authenticated endpoint", async () => {
    stubApiFetch(() => new Response(null, { status: 200 }));

    await expect(changePassword("old-password", "new-password")).resolves.toBeUndefined();
    expect(fetch).toHaveBeenCalledWith("/api/auth/change-password", expect.objectContaining({
      method: "POST",
      credentials: "include",
      body: JSON.stringify({ currentPassword: "old-password", newPassword: "new-password" }),
    }));
  });

  it("surfaces the backend error when the request fails", async () => {
    stubApiFetch(() => new Response(JSON.stringify({ detail: "Your current password is incorrect." }), { status: 400 }));

    await expect(changePassword("wrong", "new-password")).rejects.toThrow("Your current password is incorrect.");
  });
});
