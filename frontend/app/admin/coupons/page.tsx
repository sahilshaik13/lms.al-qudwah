'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { AdminShell } from '@/components/lms/admin-shell';
import { AdminCouponsView } from '@/components/lms/admin-coupons-view';
import { Skeleton } from '@/components/ui/skeleton';

export default function AdminCouponsPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();

  useEffect(() => {
    if (authLoading) return;
    if (!user || user.role !== 'admin') {
      router.push('/auth/login');
    }
  }, [authLoading, user, router]);

  if (authLoading) {
    return (
      <AdminShell pageTitle="Coupon Management" activeNav="/admin/coupons">
        <Skeleton className="h-10 w-64 mb-8" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-grid mb-8">
          {[...Array(3)].map((_, i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-gutter-grid">
          {[...Array(3)].map((_, i) => (
            <Skeleton key={i} className="h-72 rounded-xl" />
          ))}
        </div>
      </AdminShell>
    );
  }

  return (
    <AdminShell pageTitle="Coupon Management" activeNav="/admin/coupons">
      <AdminCouponsView />
    </AdminShell>
  );
}
