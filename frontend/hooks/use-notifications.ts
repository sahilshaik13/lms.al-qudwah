'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type AppNotification,
} from '@/lib/data-api';
import { subscribeToNotifications } from '@/lib/realtime-subscriptions';
import { useAuthReady } from '@/hooks/use-auth-ready';
import { useSupabaseRealtimeToken } from '@/hooks/use-supabase-realtime-token';
import { useAuth } from '@/lib/auth-context';
import { isSupabaseConfigured } from '@/lib/supabase-browser';

const NOTIFICATIONS_POLL_MS = 30_000;

export function useNotifications() {
  const { user } = useAuth();
  const authReady = useAuthReady();
  const realtimeToken = useSupabaseRealtimeToken();
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const latestIdRef = useRef<string | null>(null);
  const initialLoadRef = useRef(true);

  const refresh = useCallback(
    async (silent = false) => {
      if (!user?.id || !authReady) return;
      if (!silent) setLoading(true);
      try {
        const data = await getNotifications();
        const newest = data.items[0];

        if (
          silent &&
          !initialLoadRef.current &&
          newest &&
          newest.id !== latestIdRef.current &&
          !newest.is_read
        ) {
          toast.info(newest.title, {
            description: newest.body ?? undefined,
            duration: 6000,
          });
        }

        if (newest) {
          latestIdRef.current = newest.id;
        }
        initialLoadRef.current = false;

        setItems(data.items);
        setUnreadCount(data.unread_count);
      } catch {
        if (!silent) {
          setItems([]);
          setUnreadCount(0);
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [user?.id, authReady]
  );

  useEffect(() => {
    if (!user?.id || !authReady) {
      setItems([]);
      setUnreadCount(0);
      setLoading(false);
      latestIdRef.current = null;
      initialLoadRef.current = true;
      return;
    }

    void refresh();

    const realtimeChannel =
      isSupabaseConfigured() && realtimeToken
        ? subscribeToNotifications(user.id, realtimeToken, () => {
            void refresh(true);
          })
        : null;

    const onFocus = () => {
      void refresh(true);
    };
    window.addEventListener('focus', onFocus);

    const pollTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refresh(true);
      }
    }, NOTIFICATIONS_POLL_MS);

    return () => {
      realtimeChannel?.unsubscribe();
      window.removeEventListener('focus', onFocus);
      window.clearInterval(pollTimer);
    };
  }, [user?.id, authReady, realtimeToken, refresh]);

  const markRead = useCallback(async (id: string) => {
    await markNotificationRead(id);
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    setUnreadCount((c) => Math.max(0, c - 1));
  }, []);

  const markAllRead = useCallback(async () => {
    await markAllNotificationsRead();
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
    setUnreadCount(0);
  }, []);

  return { items, unreadCount, loading, refresh, markRead, markAllRead };
}
