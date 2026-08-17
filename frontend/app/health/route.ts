import { NextResponse } from 'next/server';
import { getBackendOrigin } from '@/lib/backend-proxy';

export const dynamic = 'force-dynamic';

export async function GET() {
  const backend = getBackendOrigin();
  try {
    const res = await fetch(`${backend}/health`, { cache: 'no-store' });
    if (!res.ok) {
      return NextResponse.json({ ok: false, error: `HTTP ${res.status}` }, { status: res.status });
    }
    const data = await res.json();
    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json({ ok: false, error: 'Backend unreachable' }, { status: 500 });
  }
}
