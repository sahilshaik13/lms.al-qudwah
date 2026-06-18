'use client';

import { useEffect, useState } from 'react';
import type { User } from '@/lib/types';
import { createSupabaseBrowserClient } from '@/lib/supabase/ssr-client';
import { isSupabaseConfigured } from '@/lib/supabase-browser';

function readOAuthAvatarUrl(metadata: Record<string, unknown> | undefined): string | null {
  if (!metadata) return null;
  for (const key of ['avatar_url', 'picture'] as const) {
    const value = metadata[key];
    if (typeof value === 'string' && value.trim().startsWith('https://')) {
      return value.trim();
    }
  }
  return null;
}

/** Custom SVG upload wins; then backend URL; then live Supabase OAuth metadata. */
export function useResolvedProfileAvatar(user: User | null) {
  const [oauthUrl, setOauthUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!user?.id || user.profile_picture_svg || user.profile_picture_url) {
      setOauthUrl(null);
      return;
    }
    if (!isSupabaseConfigured()) return;

    let cancelled = false;
    void createSupabaseBrowserClient()
      .auth.getUser()
      .then(({ data }) => {
        if (cancelled) return;
        setOauthUrl(readOAuthAvatarUrl(data.user?.user_metadata));
      })
      .catch(() => {
        if (!cancelled) setOauthUrl(null);
      });

    return () => {
      cancelled = true;
    };
  }, [user?.id, user?.profile_picture_svg, user?.profile_picture_url]);

  return {
    profilePictureSvg: user?.profile_picture_svg ?? null,
    profilePictureUrl: user?.profile_picture_url ?? oauthUrl,
  };
}
