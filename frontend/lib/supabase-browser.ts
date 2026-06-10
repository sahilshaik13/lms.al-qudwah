import { createClient, SupabaseClient } from '@supabase/supabase-js';

let cachedClient: SupabaseClient | null = null;
let cachedToken: string | null = null;
let cachedAnonClient: SupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

export function hasSupabaseJwt(accessToken: string | null | undefined): boolean {
  return Boolean(accessToken && accessToken.includes('.'));
}

function createBrowserClient(accessToken: string | null): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

  const client = createClient(url, anonKey, {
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
    client.realtime.setAuth(accessToken);
  }

  return client;
}

/** Anon client for public catalog Realtime (published courses — no login required). */
export function getSupabaseAnonClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!cachedAnonClient) {
    cachedAnonClient = createBrowserClient(null);
  }
  return cachedAnonClient;
}

/** Authenticated client — pass JWT from GET /auth/realtime-token (cookie sessions). */
export function getSupabaseBrowserClient(accessToken: string | null): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!hasSupabaseJwt(accessToken)) return null;

  if (cachedClient) {
    if (cachedToken !== accessToken) {
      cachedClient.realtime.setAuth(accessToken ?? '');
      cachedToken = accessToken;
    }
    return cachedClient;
  }

  cachedClient = createBrowserClient(accessToken);
  cachedToken = accessToken;
  return cachedClient;
}
