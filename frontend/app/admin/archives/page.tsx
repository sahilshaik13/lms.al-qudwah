'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { AdminShell } from '@/components/lms/admin-shell';
import { AdminArchivesView } from '@/components/lms/admin-archives-view';
import { Skeleton } from '@/components/ui/skeleton';

export default function AdminArchivesPage() {
  const router = useRouter();
  const { isAuthenticated, user, loading: authLoading } = useAuth();

  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated || user?.role !== 'admin') {
      router.push('/auth/login');
    }
  }, [authLoading, isAuthenticated, user, router]);

  if (authLoading) {
    return (
      <AdminShell pageTitle="Archives" activeNav="/admin/archives">
        <Skeleton className="h-16 w-full max-w-2xl mb-8" />
        <div className="flex gap-3 mb-8">
          {[...Array(3)].map((_, i) => (
            <Skeleton key={i} className="h-10 w-40 rounded-full" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-grid">
          <Skeleton className="lg:col-span-5 h-96 rounded-xl" />
          <Skeleton className="lg:col-span-7 h-96 rounded-xl" />
        </div>
      </AdminShell>
    );
  }

  return (
    <AdminShell pageTitle="Archives" activeNav="/admin/archives">
      <AdminArchivesView />
    </AdminShell>
  );
}
