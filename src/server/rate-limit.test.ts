import { clientKey, rateLimiter } from "./rate-limit";

describe("rateLimiter", () => {
  it("allows up to the limit in the window, then says when to come back", () => {
    const take = rateLimiter({ limit: 2, windowMs: 60_000 });
    expect(take("a", 0)).toMatchObject({ ok: true, remaining: 1 });
    expect(take("a", 1_000)).toMatchObject({ ok: true, remaining: 0 });
    expect(take("a", 2_000)).toEqual({ ok: false, remaining: 0, retryAfter: 58 });
    // Another client has its own count.
    expect(take("b", 2_000).ok).toBe(true);
    // The first request leaves the window.
    expect(take("a", 60_000).ok).toBe(true);
  });

  it("reads the first address the proxy forwarded", () => {
    const request = new Request("http://x", { headers: { "x-forwarded-for": "203.0.113.7, 10.0.0.1" } });
    expect(clientKey(request)).toBe("203.0.113.7");
    expect(clientKey(new Request("http://x"))).toBe("unknown");
  });
});
