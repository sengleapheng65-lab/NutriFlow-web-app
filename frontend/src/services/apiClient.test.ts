import { afterEach, describe, expect, it, vi } from "vitest";

import { apiFetch, clearCsrfToken } from "./apiClient";
import { apiCalls, stubApiFetch } from "./testFetch";

afterEach(() => {
  vi.restoreAllMocks();
  clearCsrfToken();
});

describe("apiFetch", () => {
  it("does not fetch a CSRF token for read-only requests", async () => {
    const mock = stubApiFetch(() => new Response("[]", { status: 200 }));

    await apiFetch("/api/meals");

    expect(mock).toHaveBeenCalledTimes(1);
    expect(mock).toHaveBeenCalledWith("/api/meals", { credentials: "include" });
  });

  it("sends the CSRF token and session cookie on state-changing requests", async () => {
    const mock = stubApiFetch(() => new Response(null, { status: 204 }));

    await apiFetch("/api/meals/3", { method: "DELETE" });
    await apiFetch("/api/meals/4", { method: "DELETE" });

    const calls = apiCalls(mock);
    expect(calls).toHaveLength(2);
    for (const [, init] of calls) {
      expect(init?.credentials).toBe("include");
      expect(new Headers(init?.headers).get("X-CSRF-TOKEN")).toBe("test-token");
    }
    // The token is fetched once and reused.
    expect(mock.mock.calls.filter(([url]) => String(url).endsWith("/auth/csrf"))).toHaveLength(1);
  });

  it("refreshes the token and retries once when the server rejects it", async () => {
    let attempts = 0;
    const mock = stubApiFetch(() => new Response(null, { status: ++attempts === 1 ? 403 : 200 }));

    const response = await apiFetch("/api/profile", { method: "PUT", body: "{}" });

    expect(response.status).toBe(200);
    expect(apiCalls(mock)).toHaveLength(2);
    expect(mock.mock.calls.filter(([url]) => String(url).endsWith("/auth/csrf"))).toHaveLength(2);
  });
});
