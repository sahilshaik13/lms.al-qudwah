import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

function backendUrl(): string {
  return process.env.BACKEND_URL || 'http://127.0.0.1:8000';
}

function loginErrorRedirect(origin: string, message: string): NextResponse {
  return NextResponse.redirect(
    `${origin}/auth/login?oauth_error=${encodeURIComponent(message)}`
  );
}

function copyCookies(source: NextResponse, target: NextResponse): void {
  source.cookies.getAll().forEach((cookie) => {
    target.cookies.set(cookie.name, cookie.value);
  });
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

  const cookieResponse = NextResponse.next();

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieResponse.cookies.set(name, value, options);
          });
        },
      },
    }
  );

  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.session) {
    return loginErrorRedirect(
      origin,
      error?.message || 'Could not complete Google sign-in'
    );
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

  const response = NextResponse.redirect(`${origin}${destination}`);
  copyCookies(cookieResponse, response);
  appendBackendCookies(backendRes, response);
  return response;
}
