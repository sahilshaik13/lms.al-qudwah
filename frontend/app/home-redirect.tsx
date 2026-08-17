'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';

export function HomeRedirect() {
  const router = useRouter();
  const { isAuthenticated, user, loading } = useAuth();

  useEffect(() => {
    if (loading) return;
    if (isAuthenticated) {
      router.replace(user?.role === 'admin' ? '/admin' : '/dashboard');
      return;
    }
    router.replace('/courses');
  }, [isAuthenticated, loading, router, user?.role]);

  return (
    <div className="min-h-screen flex items-center justify-center text-on-surface-variant">
      Loading…
    </div>
  );
}
