import { cookies } from 'next/headers';
import { NextResponse, type NextRequest } from 'next/server';
import { getBackendOrigin } from '@/lib/backend-proxy';
import { createSupabaseCallbackClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function backendUrl(): string {
  return getBackendOrigin();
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

async function appendSupabaseCookies(target: NextResponse): Promise<void> {
  const cookieStore = await cookies();
  for (const cookie of cookieStore.getAll()) {
    target.cookies.set(cookie);
  }
}

export async function GET(request: NextRequest) {
  const { searchParams, origin: requestOrigin } = request.nextUrl;
  const origin = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '') || requestOrigin;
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

  const supabase = await createSupabaseCallbackClient(request);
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
  await appendSupabaseCookies(redirectResponse);
  appendBackendCookies(backendRes, redirectResponse);
  return redirectResponse;
}
