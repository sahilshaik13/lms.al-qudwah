import { createSupabaseBrowserClient } from '@/lib/supabase/ssr-client';
import { isSupabaseConfigured } from '@/lib/supabase-browser';

export function isGoogleAuthConfigured(): boolean {
  return isSupabaseConfigured();
}

/**
 * Start Google OAuth (PKCE). The code verifier is stored in cookies via @supabase/ssr.
 * Completion runs server-side at GET /auth/callback (route handler).
 */
export async function startGoogleSignIn(redirectPath?: string | null): Promise<void> {
  const supabase = createSupabaseBrowserClient();
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const callback = new URL('/auth/callback', origin);
  if (redirectPath && redirectPath.startsWith('/')) {
    callback.searchParams.set('redirect', redirectPath);
  }

  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: callback.toString(),
      queryParams: {
        access_type: 'offline',
        prompt: 'select_account',
      },
    },
  });

  if (error) {
    throw new Error(error.message || 'Could not start Google sign-in');
  }
}
