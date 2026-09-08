import { NextRequest, NextResponse } from 'next/server';
import { refreshSupabaseSession } from '@/lib/supabase/proxy-session';
import { getLmsGlobalConfig } from '@/lib/lms-global-config';

const ACCESS_TOKEN_COOKIE = 'access_token';
const USER_ROLE_COOKIE = 'user_role';

const PROTECTED_PREFIXES = ['/dashboard', '/settings'];
const ADMIN_PREFIX = '/admin';
const NOINDEX_PATHS = ['/admin', '/dashboard', '/settings', '/student'];
const MAINTENANCE_EXEMPT_PREFIXES = ['/maintenance', '/api/', '/auth/', '/health'];

const BLOCKED_BOTS =
  /GPTBot|ChatGPT-User|Google-Extended|CCBot|anthropic-ai|Claude-Web|Bytespider|cohere-ai|Diffbot|PerplexityBot|Amazonbot|FacebookBot|Meta-ExternalAgent|Omgilibot|YouBot|AhrefsBot|SemrushBot|MJ12bot|DotBot|BLEXBot|DataForSeoBot|PetalBot/i;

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

function applySecurityHeaders(response: NextResponse, pathname: string): NextResponse {
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('X-Frame-Options', 'SAMEORIGIN');
  response.headers.set('X-XSS-Protection', '1; mode=block');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), interest-cohort=()');
  response.headers.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
  response.headers.set('X-Permitted-Cross-Domain-Policies', 'none');

  if (NOINDEX_PATHS.some((p) => pathname.startsWith(p))) {
    response.headers.set('X-Robots-Tag', 'noindex, nofollow');
    response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  }

  return response;
}

export async function proxy(request: NextRequest) {
  const ua = request.headers.get('user-agent') || '';
  const { pathname } = request.nextUrl;

  if (BLOCKED_BOTS.test(ua)) {
    return new NextResponse('Forbidden', {
      status: 403,
      headers: { 'X-Robots-Tag': 'noindex, nofollow' },
    });
  }

  const maintenanceExempt = MAINTENANCE_EXEMPT_PREFIXES.some((prefix) =>
    pathname.startsWith(prefix)
  );
  if (!maintenanceExempt) {
    const runtimeConfig = await getLmsGlobalConfig();
    if (runtimeConfig.maintenance.enabled) {
      const role = request.cookies.get(USER_ROLE_COOKIE)?.value;
      const isAdmin = runtimeConfig.maintenance.allow_admin && role === 'admin';
      if (!isAdmin && pathname !== '/maintenance') {
        return NextResponse.redirect(new URL('/maintenance', request.url));
      }
    }
  }

  // OAuth callback must keep PKCE verifier cookies untouched until exchange completes.
  if (pathname === '/auth/callback') {
    return applySecurityHeaders(NextResponse.next({ request }), pathname);
  }

  const supabaseResponse = await refreshSupabaseSession(request);

  if (pathname.startsWith('/auth/')) {
    return applySecurityHeaders(supabaseResponse, pathname);
  }

  const isAdminRoute = pathname.startsWith(ADMIN_PREFIX);
  const isProtected =
    isAdminRoute || PROTECTED_PREFIXES.some((prefix) => pathname.startsWith(prefix));

  if (!isProtected) {
    return applySecurityHeaders(supabaseResponse, pathname);
  }

  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;
  if (!accessToken) {
    return applySecurityHeaders(mergeCookies(supabaseResponse, loginRedirect(request)), pathname);
  }

  if (isAdminRoute) {
    const role = request.cookies.get(USER_ROLE_COOKIE)?.value;
    if (role !== 'admin') {
      return applySecurityHeaders(
        mergeCookies(
          supabaseResponse,
          NextResponse.redirect(new URL('/dashboard', request.url))
        ),
        pathname
      );
    }
  }

  return applySecurityHeaders(supabaseResponse, pathname);
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|icon|robots.txt|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
};
