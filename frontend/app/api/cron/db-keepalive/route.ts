import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

function getBackendHealthUrl(): string {
  const fromPublic = process.env.NEXT_PUBLIC_API_URL?.replace(/\/api\/v1\/?$/, '');
  const backend = process.env.BACKEND_URL || fromPublic || 'http://127.0.0.1:8000';
  return `${backend.replace(/\/$/, '')}/health`;
}

function isAuthorized(request: NextRequest): boolean {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return process.env.NODE_ENV === 'development';
  }
  const authHeader = request.headers.get('authorization');
  return authHeader === `Bearer ${cronSecret}`;
}

/** Vercel cron: ping backend /health (SELECT 1) to keep Postgres from idling out. */
export async function GET(request: NextRequest) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const healthUrl = getBackendHealthUrl();

  try {
    const response = await fetch(healthUrl, {
      method: 'GET',
      cache: 'no-store',
      signal: AbortSignal.timeout(25_000),
    });

    const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    const dbOk = body.db === 'ok';

    if (!response.ok || !dbOk) {
      return NextResponse.json(
        {
          ok: false,
          healthUrl,
          status: response.status,
          db: body.db ?? 'unknown',
          backend: body,
        },
        { status: 502 },
      );
    }

    return NextResponse.json({
      ok: true,
      pinged_at: new Date().toISOString(),
      healthUrl,
      db: body.db,
      backend_status: body.status,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Health check failed';
    return NextResponse.json(
      { ok: false, healthUrl, error: message },
      { status: 502 },
    );
  }
}
