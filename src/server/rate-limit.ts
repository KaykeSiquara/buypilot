// A sliding-window limit per client, kept in memory. On a serverless host each
// instance keeps its own count, so this caps bursts from one address rather
// than enforcing an exact global quota. Enough for a demo that spends nothing;
// a deploy that pays for live calls should put a shared store behind it.

export interface RateLimitResult {
  readonly ok: boolean;
  readonly remaining: number;
  /** Seconds until the next request is allowed, when it is not. */
  readonly retryAfter: number;
}

export function rateLimiter({ limit, windowMs }: { readonly limit: number; readonly windowMs: number }) {
  const hits = new Map<string, number[]>();
  return function take(key: string, now = Date.now()): RateLimitResult {
    const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    if (recent.length >= limit) {
      hits.set(key, recent);
      return { ok: false, remaining: 0, retryAfter: Math.max(1, Math.ceil((recent[0]! + windowMs - now) / 1000)) };
    }
    recent.push(now);
    hits.set(key, recent);
    if (hits.size > 5000) {
      for (const [k, times] of hits) if (!times.some((t) => now - t < windowMs)) hits.delete(k);
    }
    return { ok: true, remaining: limit - recent.length, retryAfter: 0 };
  };
}

/** The client's address as the host reports it; one shared bucket when there is none. */
export function clientKey(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
}
