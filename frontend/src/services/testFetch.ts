import { vi } from "vitest";

/** Stubs fetch so the CSRF bootstrap call gets a token and every other call gets `respond()`. */
export function stubApiFetch(respond: (url: string, init?: RequestInit) => Response) {
  const mock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith("/auth/csrf")) {
      return new Response(JSON.stringify({ headerName: "X-CSRF-TOKEN", token: "test-token" }), { status: 200 });
    }
    return respond(url, init);
  });
  vi.stubGlobal("fetch", mock);
  return mock;
}

/** The fetch calls made to anything other than the CSRF bootstrap endpoint. */
export function apiCalls(mock: ReturnType<typeof stubApiFetch>) {
  return mock.mock.calls.filter(([url]) => !String(url).endsWith("/auth/csrf"));
}
