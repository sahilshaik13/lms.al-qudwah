import { NextRequest, NextResponse } from 'next/server';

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

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith('/auth/')) {
    return NextResponse.next();
  }

  const isAdminRoute = pathname.startsWith(ADMIN_PREFIX);
  const isProtected =
    isAdminRoute || PROTECTED_PREFIXES.some((prefix) => pathname.startsWith(prefix));

  if (!isProtected) {
    return NextResponse.next();
  }

  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;
  if (!accessToken) {
    return loginRedirect(request);
  }

  if (isAdminRoute) {
    const role = request.cookies.get(USER_ROLE_COOKIE)?.value;
    if (role !== 'admin') {
      return NextResponse.redirect(new URL('/dashboard', request.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/dashboard/:path*', '/admin/:path*', '/settings/:path*'],
};
