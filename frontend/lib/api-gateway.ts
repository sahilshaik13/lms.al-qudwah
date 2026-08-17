import { NextRequest, NextResponse } from 'next/server';

export type GatewayTier = 'auth' | 'write' | 'read' | 'webhook';

export type GatewayRateLimitResult = {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfter: number;
  tier: GatewayTier;
};

type Bucket = { count: number; expiresAt: number };

const buckets = new Map<string, Bucket>();
let lastCleanup = 0;

const AUTH_PATH_RE =
  /^\/api\/v1\/auth\/(login|register|forgot-password|reset-password|refresh|oauth)(\/|$)/;
const WEBHOOK_PATH_RE =
  /^\/api\/v1\/(courses\/admin\/videos\/webhook|webhooks\/stripe)$/;
const BLOCKED_PATH_RE = /(\.\.|%2e%2e|%00|\\x00)/i;
const MAX_PATH_SEGMENTS = 12;
const MAX_BODY_BYTES = 25 * 1024 * 1024;

function envInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/** Off by default — backend Redis rate limiting is authoritative; edge limits add latency on burst loads. */
function gatewayEnabled(): boolean {
  const raw = process.env.GATEWAY_RATE_LIMIT_ENABLED;
  if (raw === undefined) return false;
  return ['1', 'true', 'yes', 'on'].includes(raw.toLowerCase());
}

function windowSeconds(): number {
  return Math.max(envInt('GATEWAY_RATE_LIMIT_WINDOW_SECONDS', 60), 1);
}

function tierLimit(tier: GatewayTier): number {
  const limits: Record<GatewayTier, [string, number]> = {
    auth: ['GATEWAY_RATE_LIMIT_AUTH', 10],
    write: ['GATEWAY_RATE_LIMIT_WRITE', 40],
    read: ['GATEWAY_RATE_LIMIT_READ', 120],
    webhook: ['GATEWAY_RATE_LIMIT_WEBHOOK', 200],
  };
  const [envName, fallback] = limits[tier];
  return Math.max(envInt(envName, fallback), 1);
}

function cleanup(now: number): void {
  if (now - lastCleanup < 30_000) return;
  lastCleanup = now;
  for (const [key, bucket] of buckets) {
    if (bucket.expiresAt <= now) buckets.delete(key);
  }
}

export function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0]?.trim() || 'unknown';
  const realIp = request.headers.get('x-real-ip');
  if (realIp) return realIp.trim();
  return 'unknown';
}

export function resolveGatewayTier(path: string, method: string): GatewayTier | null {
  const upper = method.toUpperCase();
  if (upper === 'OPTIONS') return null;
  if (WEBHOOK_PATH_RE.test(path)) return 'webhook';
  if (AUTH_PATH_RE.test(path)) return 'auth';
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(upper)) return 'write';
  return 'read';
}

export function validateGatewayPath(pathSegments: string[]): string | null {
  if (pathSegments.length === 0) return 'Missing API path.';
  if (pathSegments.length > MAX_PATH_SEGMENTS) return 'API path too deep.';
  for (const segment of pathSegments) {
    if (!segment || segment === '.' || segment === '..') return 'Invalid API path.';
    if (BLOCKED_PATH_RE.test(segment)) return 'Invalid API path.';
  }
  return null;
}

export function checkGatewayRateLimit(
  clientId: string,
  tier: GatewayTier,
): GatewayRateLimitResult {
  const limit = tierLimit(tier);
  const window = windowSeconds();
  const now = Date.now();
  const bucketIndex = Math.floor(now / (window * 1000));
  const expiresAt = (bucketIndex + 1) * window * 1000;
  const key = `${tier}:${clientId}:${bucketIndex}`;

  cleanup(now);
  const existing = buckets.get(key);
  if (!existing) {
    buckets.set(key, { count: 1, expiresAt });
    return { allowed: true, limit, remaining: Math.max(limit - 1, 0), retryAfter: 0, tier };
  }

  existing.count += 1;
  if (existing.count > limit) {
    const retryAfter = Math.max(Math.ceil((expiresAt - now) / 1000), 1);
    return { allowed: false, limit, remaining: 0, retryAfter, tier };
  }
  return {
    allowed: true,
    limit,
    remaining: Math.max(limit - existing.count, 0),
    retryAfter: 0,
    tier,
  };
}

export function gatewayRateLimitResponse(result: GatewayRateLimitResult): NextResponse {
  const body = {
    detail: 'Too many requests. Please slow down and try again shortly.',
    retry_after_seconds: result.retryAfter,
  };
  return NextResponse.json(body, {
    status: 429,
    headers: {
      'Retry-After': String(result.retryAfter),
      'X-RateLimit-Limit': String(result.limit),
      'X-RateLimit-Remaining': '0',
      'X-RateLimit-Tier': result.tier,
      'X-Api-Gateway': 'lms-frontend',
    },
  });
}

export function gatewayValidationResponse(message: string, status = 400): NextResponse {
  return NextResponse.json(
    { detail: message },
    { status, headers: { 'X-Api-Gateway': 'lms-frontend' } },
  );
}

export function applyGatewayHeaders(
  response: NextResponse,
  requestId: string,
  rateLimit?: GatewayRateLimitResult,
): void {
  response.headers.set('X-Request-Id', requestId);
  response.headers.set('X-Api-Gateway', 'lms-frontend');
  if (rateLimit) {
    response.headers.set('X-RateLimit-Limit', String(rateLimit.limit));
    response.headers.set('X-RateLimit-Remaining', String(rateLimit.remaining));
    response.headers.set('X-RateLimit-Tier', rateLimit.tier);
  }
}

export function createRequestId(request: NextRequest): string {
  return request.headers.get('x-request-id') || crypto.randomUUID();
}

export function validateGatewayBody(request: NextRequest): string | null {
  const method = request.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return null;
  const contentLength = request.headers.get('content-length');
  if (!contentLength) return null;
  const size = Number.parseInt(contentLength, 10);
  if (!Number.isFinite(size)) return 'Invalid Content-Length header.';
  if (size > MAX_BODY_BYTES) return 'Request body too large.';
  return null;
}

export function shouldApplyGatewayRateLimit(): boolean {
  return gatewayEnabled();
}

/** Reset in-memory buckets (tests only). */
export function resetGatewayRateLimits(): void {
  buckets.clear();
  lastCleanup = 0;
}

export function runGatewayChecks(
  request: NextRequest,
  pathSegments: string[],
): NextResponse | { requestId: string; clientIp: string; rateLimit?: GatewayRateLimitResult } {
  const pathError = validateGatewayPath(pathSegments);
  if (pathError) return gatewayValidationResponse(pathError);

  const bodyError = validateGatewayBody(request);
  if (bodyError) return gatewayValidationResponse(bodyError, 413);

  const requestId = createRequestId(request);
  const clientIp = getClientIp(request);
  const apiPath = `/api/v1/${pathSegments.map(encodeURIComponent).join('/')}`;
  const tier = resolveGatewayTier(apiPath, request.method);

  if (!shouldApplyGatewayRateLimit() || tier === null) {
    return { requestId, clientIp };
  }

  const rateLimit = checkGatewayRateLimit(clientIp, tier);
  if (!rateLimit.allowed) return gatewayRateLimitResponse(rateLimit);
  return { requestId, clientIp, rateLimit };
}
