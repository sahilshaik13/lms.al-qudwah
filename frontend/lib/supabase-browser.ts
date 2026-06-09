import { createClient, SupabaseClient } from '@supabase/supabase-js';

let cachedClient: SupabaseClient | null = null;
let cachedToken: string | null = null;

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

export function getSupabaseBrowserClient(accessToken: string | null): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;

  // The access token is now an httpOnly cookie; JS no longer holds a real JWT
  // (only a non-JWT session sentinel). Without a real token we cannot
  // authenticate the browser client, so direct reads/realtime are disabled and
  // callers fall back to the cookie-authenticated backend API.
  if (!accessToken || !accessToken.includes('.')) return null;

  if (cachedClient && cachedToken === accessToken) {
    return cachedClient;
  }

  cachedClient = createClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
    },
  });

  if (accessToken) {
    cachedClient.realtime.setAuth(accessToken);
  }

  cachedToken = accessToken;
  return cachedClient;
}
