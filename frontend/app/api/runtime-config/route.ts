import { NextResponse } from 'next/server';
import { getLmsGlobalConfig, toPublicRuntimeConfig } from '@/lib/lms-global-config';

export const runtime = 'nodejs';

export async function GET() {
  const config = toPublicRuntimeConfig(await getLmsGlobalConfig());

  return NextResponse.json(config, {
    headers: {
      'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60',
    },
  });
}
