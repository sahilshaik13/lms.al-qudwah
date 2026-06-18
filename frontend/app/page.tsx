'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';

export default function Page() {
  const router = useRouter();
  const { isAuthenticated, loading, user } = useAuth();

  useEffect(() => {
    if (loading) return;

    if (!isAuthenticated) {
      router.replace('/auth/login');
      return;
    }

    if (user?.role === 'admin') {
      router.replace('/admin');
      return;
    }

    router.replace('/dashboard');
  }, [isAuthenticated, loading, user, router]);

  return (
    <div className="min-h-screen bg-black flex items-center justify-center">
      <p className="font-text-sm text-text-sm text-on-surface-variant">Loading…</p>
    </div>
  );
}
