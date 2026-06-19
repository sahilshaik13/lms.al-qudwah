'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { AdminShell } from '@/components/lms/admin-shell';
import { AdminKpiCard } from '@/components/lms/admin-kpi-card';
import { MaterialIcon } from '@/components/lms/material-icon';
import { Skeleton } from '@/components/ui/skeleton';
import { useAdminAnalytics } from '@/hooks/use-admin-analytics';
import { AnalyticsTimeseriesSection } from '@/components/analytics-timeseries-section';
import { resolveDisplayName } from '@/lib/profile-picture-svg';

export default function AdminDashboardPage() {
  const router = useRouter();
  const { isAuthenticated, user, loading: authLoading } = useAuth();
  const { analytics, loading, syncing, error, streamConnected } = useAdminAnalytics(user?.id);

  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated || user?.role !== 'admin') {
      router.push('/auth/login');
    }
  }, [authLoading, isAuthenticated, user, router]);

  const showSkeleton = authLoading || (loading && analytics.total_courses === 0 && !error);
  const firstName = resolveDisplayName(user?.full_name, user?.email).split(/\s+/)[0];

  if (showSkeleton) {
    return (
      <AdminShell activeNav="/admin">
        <Skeleton className="h-10 w-64 mb-8" />
        <div className="grid grid-cols-3 gap-2 md:gap-gutter-grid">
          {[...Array(3)].map((_, i) => (
            <Skeleton key={i} className="h-20 md:h-40 rounded-xl" />
          ))}
        </div>
      </AdminShell>
    );
  }

  return (
    <AdminShell activeNav="/admin">
      <section className="mb-stack-lg flex flex-col md:flex-row justify-between items-start md:items-end gap-stack-md">
        <div className="min-w-0">
          <h2 className="font-text-3xl text-text-3xl text-secondary mb-2 sm:font-text-hero sm:text-text-hero">
            Welcome back,
            <br />
            {firstName}
          </h2>
          <p className="font-text-sm text-text-sm text-on-surface-variant">
            Real-time platform metrics and activity.
            {streamConnected && <span className="ml-2 text-primary">Live stream</span>}
            {!streamConnected && syncing && <span className="ml-2 text-primary">Updating...</span>}
          </p>
        </div>
        <Link
          href="/admin/analytics"
          className="bg-primary text-black hover:bg-primary-fixed-dim hover:text-black font-text-base text-text-base font-semibold px-6 py-2 rounded-lg transition-colors flex items-center justify-center gap-2 w-full sm:w-auto"
        >
          <MaterialIcon name="monitoring" size={18} />
          View Analytics
        </Link>
      </section>

      <div className="grid grid-cols-3 gap-2 md:gap-gutter-grid mb-stack-lg">
        <AdminKpiCard
          label="Total Courses"
          value={String(analytics.total_courses)}
          icon="menu_book"
          tone="primary"
          href="/admin/courses"
        />
        <AdminKpiCard
          label="Total Students"
          value={String(analytics.total_students)}
          icon="school"
          tone="secondary"
          hint="Enrolled learners across all courses"
        />
        <AdminKpiCard
          label="Total Revenue"
          value={`$${analytics.total_revenue.toFixed(2)}`}
          icon="payments"
          tone="tertiary"
          href="/admin/analytics"
          hint="Lifetime platform revenue"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-gutter-grid mb-stack-lg">
        <div className="order-2 lg:order-1 lg:col-span-2 bg-surface-container border border-surface-variant rounded-xl p-padding-card min-h-[320px]">
          <AnalyticsTimeseriesSection
            scope={{ type: 'overall' }}
            title="Enrollment Trends"
            compact
            showViewAllLink
            instructorId={user?.id}
          />
        </div>

        <div className="order-1 lg:order-2 bg-surface-container border border-surface-variant rounded-xl p-3 flex flex-col">
          <h3 className="font-text-base text-text-base font-semibold text-on-surface mb-2">Quick Actions</h3>
          <div className="flex flex-col gap-1">
            <Link
              href="/admin/create-course"
              className="flex items-center gap-2 px-2 py-1.5 rounded-lg border border-surface-variant hover:border-primary hover:bg-surface-container transition-colors"
            >
              <MaterialIcon name="add_circle" className="text-primary" size={18} />
              <span className="font-text-sm text-on-surface">Create New Course</span>
            </Link>
            <Link
              href="/admin/courses"
              className="flex items-center gap-2 px-2 py-1.5 rounded-lg border border-surface-variant hover:border-primary hover:bg-surface-container transition-colors"
            >
              <MaterialIcon name="edit_note" className="text-secondary" size={18} />
              <span className="font-text-sm text-on-surface">Manage Courses</span>
            </Link>
            <Link
              href="/courses?preview=1"
              className="flex items-center gap-2 px-2 py-1.5 rounded-lg border border-surface-variant hover:border-primary hover:bg-surface-container transition-colors"
            >
              <MaterialIcon name="visibility" className="text-tertiary" size={18} />
              <span className="font-text-sm text-on-surface">Preview Student Catalog</span>
            </Link>
          </div>
        </div>

      </div>

      <div className="bg-surface-container border border-surface-variant rounded-xl p-3 md:p-padding-card">
        <h3 className="font-text-base md:font-text-xl text-text-base md:text-text-xl font-semibold text-on-surface mb-2 md:mb-4">Getting Started</h3>
        <ol className="space-y-1 md:space-y-2 font-text-xs md:font-text-sm text-text-xs md:text-text-sm text-on-surface-variant list-decimal list-inside">
          <li>Create courses in Create Course</li>
          <li>Add sections and upload lesson videos</li>
          <li>Publish courses to make them visible to students</li>
          <li>Monitor progress and revenue in Analytics</li>
        </ol>
      </div>
    </AdminShell>
  );
}
