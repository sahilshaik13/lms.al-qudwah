import { NextRequest, NextResponse } from 'next/server';
import { applyGatewayHeaders, runGatewayChecks } from '@/lib/api-gateway';

const HOP_BY_HOP = new Set([
  'connection',
  'content-length',
  'host',
  'keep-alive',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]);

/** Dropped after fetch decompresses the backend body — forwarding them breaks browsers. */
const STRIP_PROXY_RESPONSE = new Set([
  'content-encoding',
  'content-length',
  'transfer-encoding',
]);

export function getBackendOrigin(): string {
  const fromPublic = process.env.NEXT_PUBLIC_API_URL?.replace(/\/api\/v1\/?$/, '');
  const backend = process.env.BACKEND_URL || fromPublic || 'http://127.0.0.1:8000';
  return backend.replace(/\/$/, '');
}

/**
 * Parse a raw Set-Cookie string into name, value and options so we can
 * call NextResponse.cookies.set() — which serialises each cookie correctly
 * and avoids Next.js accidentally joining multiple Set-Cookie values with
 * a comma (which breaks the browser's cookie parser).
 */
function parseSetCookieString(cookieString: string) {
  const parts = cookieString.split(';').map((p) => p.trim());
  const [nameValue, ...optionsParts] = parts;
  const eqIdx = nameValue.indexOf('=');
  const name = eqIdx === -1 ? nameValue : nameValue.slice(0, eqIdx);
  const value = eqIdx === -1 ? '' : nameValue.slice(eqIdx + 1);

  const options: {
    maxAge?: number;
    domain?: string;
    path?: string;
    expires?: Date;
    httpOnly?: boolean;
    secure?: boolean;
    sameSite?: 'strict' | 'lax' | 'none';
  } = {};

  for (const part of optionsParts) {
    const eIdx = part.indexOf('=');
    const key = (eIdx === -1 ? part : part.slice(0, eIdx)).toLowerCase().trim();
    const val = eIdx === -1 ? '' : part.slice(eIdx + 1).trim();

    if (key === 'max-age') options.maxAge = parseInt(val, 10);
    else if (key === 'domain') options.domain = val;
    else if (key === 'path') options.path = val;
    else if (key === 'expires') options.expires = new Date(val);
    else if (key === 'httponly') options.httpOnly = true;
    else if (key === 'secure') options.secure = true;
    else if (key === 'samesite')
      options.sameSite = val.toLowerCase() as 'strict' | 'lax' | 'none';
  }

  return { name, value, options };
}

function appendSetCookies(from: Response, to: NextResponse): void {
  const setCookies =
    typeof from.headers.getSetCookie === 'function'
      ? from.headers.getSetCookie()
      : ([from.headers.get('set-cookie')].filter(Boolean) as string[]);

  for (const cookieStr of setCookies) {
    if (!cookieStr) continue;
    try {
      const { name, value, options } = parseSetCookieString(cookieStr);
      to.cookies.set(name, value, options);
    } catch {
      // Fallback: forward raw header (may be joined, but better than dropping)
      to.headers.append('Set-Cookie', cookieStr);
    }
  }
}

/** Proxy /api/v1/* to the FastAPI backend and relay Set-Cookie (rewrites drop cookies). */
export async function proxyToBackend(
  request: NextRequest,
  pathSegments: string[],
): Promise<NextResponse> {
  const gateway = runGatewayChecks(request, pathSegments);
  if (gateway instanceof NextResponse) return gateway;

  const { requestId, clientIp, rateLimit } = gateway;
  const path = pathSegments.map(encodeURIComponent).join('/');
  const url = new URL(`${getBackendOrigin()}/api/v1/${path}`);
  request.nextUrl.searchParams.forEach((value, key) => {
    url.searchParams.set(key, value);
  });

  const headers = new Headers();
  request.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (HOP_BY_HOP.has(lower) || lower === 'accept-encoding') {
      return;
    }
    headers.set(key, value);
  });
  headers.set('Accept-Encoding', 'identity');
  headers.set('X-Request-Id', requestId);
  if (!headers.has('X-Forwarded-For')) {
    headers.set('X-Forwarded-For', clientIp);
  }

  const init: RequestInit = {
    method: request.method,
    headers,
    cache: 'no-store',
  };

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    init.body = await request.arrayBuffer();
  }

  const backendRes = await fetch(url.toString(), init);

  const responseHeaders = new Headers();
  backendRes.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (lower === 'set-cookie' || STRIP_PROXY_RESPONSE.has(lower)) {
      return;
    }
    responseHeaders.set(key, value);
  });

  const response = new NextResponse(backendRes.body, {
    status: backendRes.status,
    statusText: backendRes.statusText,
    headers: responseHeaders,
  });

  appendSetCookies(backendRes, response);
  applyGatewayHeaders(response, requestId, rateLimit);
  return response;
}
