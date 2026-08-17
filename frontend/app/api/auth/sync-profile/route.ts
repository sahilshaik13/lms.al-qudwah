import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient, getAuthUser } from '@/lib/supabase-server';

export async function POST(req: NextRequest) {
  try {
    const user = await getAuthUser(req);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const fullName =
      body.full_name ||
      user.user_metadata?.full_name ||
      user.email?.split('@')[0] ||
      '';

    const supabaseAdmin = createAdminClient();
    const { data, error } = await supabaseAdmin
      .from('users')
      .upsert(
        {
          id: user.id,
          email: user.email!,
          full_name: fullName,
          role: 'student',
        },
        { onConflict: 'id' }
      )
      .select()
      .single();

    if (error) {
      console.error('[sync-profile]', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ user: data });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Internal server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
