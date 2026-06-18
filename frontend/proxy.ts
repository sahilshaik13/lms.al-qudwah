import { NextRequest, NextResponse } from 'next/server';
import { refreshSupabaseSession } from '@/lib/supabase/proxy-session';

const ACCESS_TOKEN_COOKIE = 'access_token';
const USER_ROLE_COOKIE = 'user_role';

const PROTECTED_PREFIXES = ['/dashboard', '/settings'];
const ADMIN_PREFIX = '/admin';

function loginRedirect(request: NextRequest): NextResponse {
  const path = request.nextUrl.pathname;
  const loginUrl = new URL('/auth/login', request.url);
  if (path && path !== '/') {
    loginUrl.searchParams.set('redirect', path);
  }
  return NextResponse.redirect(loginUrl);
}

function mergeCookies(source: NextResponse, target: NextResponse): NextResponse {
  source.cookies.getAll().forEach((cookie) => {
    target.cookies.set(cookie);
  });
  return target;
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // OAuth callback must keep PKCE verifier cookies untouched until exchange completes.
  if (pathname === '/auth/callback') {
    return NextResponse.next({ request });
  }

  const supabaseResponse = await refreshSupabaseSession(request);

  if (pathname.startsWith('/auth/')) {
    return supabaseResponse;
  }

  const isAdminRoute = pathname.startsWith(ADMIN_PREFIX);
  const isProtected =
    isAdminRoute || PROTECTED_PREFIXES.some((prefix) => pathname.startsWith(prefix));

  if (!isProtected) {
    return supabaseResponse;
  }

  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;
  if (!accessToken) {
    return mergeCookies(supabaseResponse, loginRedirect(request));
  }

  if (isAdminRoute) {
    const role = request.cookies.get(USER_ROLE_COOKIE)?.value;
    if (role !== 'admin') {
      return mergeCookies(
        supabaseResponse,
        NextResponse.redirect(new URL('/dashboard', request.url))
      );
    }
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    '/auth/:path*',
    '/dashboard/:path*',
    '/admin/:path*',
    '/settings/:path*',
  ],
};
