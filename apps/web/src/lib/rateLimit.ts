import type { NextRequest } from 'next/server';

/**
 * Small in-memory sliding-window limiter for anonymous endpoints (invitation wishes, RSVPs,
 * gift codes). One web container serves the site, so process memory is enough; a restart
 * simply forgets the windows.
 */
interface Bucket {
  times: number[];
  windowMs: number;
}

const hits = new Map<string, Bucket>();
const MAX_KEYS = 20_000;
let lastSweep = Date.now();

/** Client address as Cloudflare / the proxy reports it */
export function clientIp(req: NextRequest): string {
  const cfIp = req.headers.get('cf-connecting-ip')?.trim();
  if (cfIp) return cfIp;
  const xff = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  if (xff) return xff;
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return 'unknown';
}

function sweepExpired(now: number): void {
  hits.forEach((bucket, k) => {
    const fresh = bucket.times.filter((t) => now - t < bucket.windowMs);
    if (fresh.length === 0) hits.delete(k);
    else bucket.times = fresh;
  });
}

/** True when the caller may proceed; records the hit */
export function allowRequest(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  if (now - lastSweep > 10 * 60 * 1000 || hits.size >= MAX_KEYS) {
    lastSweep = now;
    sweepExpired(now);
    if (hits.size >= MAX_KEYS) {
      // Evict oldest key to keep memory bounded under distributed spray attacks
      const oldest = hits.keys().next().value;
      if (oldest !== undefined) hits.delete(oldest);
    }
  }
  const existing = hits.get(key);
  const times = (existing?.times ?? []).filter((t) => now - t < windowMs);
  if (times.length >= limit) {
    hits.set(key, { times, windowMs });
    return false;
  }
  times.push(now);
  hits.set(key, { times, windowMs });
  return true;
}
