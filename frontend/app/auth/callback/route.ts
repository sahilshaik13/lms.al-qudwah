import { NextResponse, type NextRequest } from 'next/server';
import { createSupabaseRouteClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function backendUrl(): string {
  return process.env.BACKEND_URL || 'http://127.0.0.1:8000';
}

function loginErrorRedirect(origin: string, message: string): NextResponse {
  return NextResponse.redirect(
    `${origin}/auth/login?oauth_error=${encodeURIComponent(message)}`
  );
}

function appendBackendCookies(backendRes: Response, target: NextResponse): void {
  if (typeof backendRes.headers.getSetCookie === 'function') {
    for (const header of backendRes.headers.getSetCookie()) {
      target.headers.append('Set-Cookie', header);
    }
    return;
  }
  const single = backendRes.headers.get('set-cookie');
  if (single) {
    target.headers.append('Set-Cookie', single);
  }
}

function mergeResponseCookies(from: NextResponse, to: NextResponse): void {
  from.cookies.getAll().forEach((cookie) => {
    to.cookies.set(cookie);
  });
}

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get('code');
  const oauthError =
    searchParams.get('error_description') || searchParams.get('error');
  const redirectPath = searchParams.get('redirect');

  if (oauthError) {
    return loginErrorRedirect(origin, oauthError);
  }

  if (!code) {
    return loginErrorRedirect(origin, 'Missing OAuth code. Please try again.');
  }

  let response = NextResponse.redirect(`${origin}/dashboard`);
  const { supabase } = createSupabaseRouteClient(request, response);

  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.session) {
    const message =
      error?.message ||
      'Could not complete Google sign-in. Try again in the same browser you started from.';
    return loginErrorRedirect(origin, message);
  }

  const backendRes = await fetch(`${backendUrl()}/api/v1/auth/oauth/callback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
    }),
  });

  if (!backendRes.ok) {
    let detail = 'Sign-in failed on the server. Please try again.';
    try {
      const body = (await backendRes.json()) as { detail?: unknown };
      if (typeof body.detail === 'string') {
        detail = body.detail;
      }
    } catch {
      // ignore parse errors
    }
    return loginErrorRedirect(origin, detail);
  }

  let payload: { user?: { role?: string } } = {};
  try {
    payload = await backendRes.json();
  } catch {
    // continue with default destination
  }

  const destination = redirectPath?.startsWith('/')
    ? redirectPath
    : payload.user?.role === 'admin'
      ? '/admin'
      : '/dashboard';

  const redirectResponse = NextResponse.redirect(`${origin}${destination}`);
  mergeResponseCookies(response, redirectResponse);
  appendBackendCookies(backendRes, redirectResponse);
  return redirectResponse;
}
