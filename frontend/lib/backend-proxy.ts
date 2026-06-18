import { NextRequest, NextResponse } from 'next/server';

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

export function getBackendOrigin(): string {
  const fromPublic = process.env.NEXT_PUBLIC_API_URL?.replace(/\/api\/v1\/?$/, '');
  const backend = process.env.BACKEND_URL || fromPublic || 'http://127.0.0.1:8000';
  return backend.replace(/\/$/, '');
}

function appendSetCookies(from: Response, to: NextResponse): void {
  if (typeof from.headers.getSetCookie === 'function') {
    for (const header of from.headers.getSetCookie()) {
      to.headers.append('Set-Cookie', header);
    }
    return;
  }
  const single = from.headers.get('set-cookie');
  if (single) {
    to.headers.append('Set-Cookie', single);
  }
}

/** Proxy /api/v1/* to the FastAPI backend and relay Set-Cookie (rewrites drop cookies). */
export async function proxyToBackend(
  request: NextRequest,
  pathSegments: string[],
): Promise<NextResponse> {
  const path = pathSegments.map(encodeURIComponent).join('/');
  const url = new URL(`${getBackendOrigin()}/api/v1/${path}`);
  request.nextUrl.searchParams.forEach((value, key) => {
    url.searchParams.set(key, value);
  });

  const headers = new Headers();
  request.headers.forEach((value, key) => {
    if (HOP_BY_HOP.has(key.toLowerCase())) {
      return;
    }
    headers.set(key, value);
  });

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
    if (key.toLowerCase() === 'set-cookie') {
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
  return response;
}
