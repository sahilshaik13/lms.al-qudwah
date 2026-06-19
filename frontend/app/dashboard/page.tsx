'use client';

import { useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';
import { useStudentEnrollments } from '@/hooks/use-student-enrollments';
import { useMyCertificates } from '@/hooks/use-my-certificates';
import { StudentShell } from '@/components/lms/student-shell';
import { LearningHeatmap } from '@/components/lms/learning-heatmap';
import { useLearningHeatmap } from '@/hooks/use-learning-heatmap';
import { MaterialIcon } from '@/components/lms/material-icon';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription } from '@/components/ui/alert';

export default function DashboardPage() {
  const router = useRouter();
  const { isAuthenticated, user, loading: authLoading } = useAuth();
  const { enrollments, loading, fromCache, error } = useStudentEnrollments(user?.id);
  const { certs } = useMyCertificates();
  const { data: heatmapData, loading: heatmapLoading } = useLearningHeatmap(user?.id);

  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated) {
      router.push('/auth/login');
      return;
    }
    if (user?.role === 'admin') router.push('/admin');
  }, [isAuthenticated, authLoading, user, router]);

  const firstName = (user?.full_name?.trim() || 'Student').split(/\s+/)[0];

  const stats = useMemo(() => {
    const completed = enrollments.filter((e) => (e.progress_percentage ?? 0) >= 100).length;
    return { completed, certificates: certs.length };
  }, [enrollments, certs.length]);

  const hero = useMemo(() => {
    const inProgress = enrollments.filter((e) => {
      const p = e.progress_percentage ?? 0;
      return p > 0 && p < 100;
    });
    const pick = inProgress[0] ?? enrollments[0];
    if (!pick) return null;
    return {
      title: pick.courses?.title ?? 'Course',
      module: pick.last_lesson_title ?? 'Continue your studies',
      description:
        pick.courses?.description?.slice(0, 140) ||
        'Continue your study with structured lessons from esteemed scholars.',
      pct: Math.round(pick.progress_percentage ?? 0),
      href: pick.last_lesson_id
        ? `/dashboard/course/${pick.course_id}?lesson=${pick.last_lesson_id}`
        : `/dashboard/course/${pick.course_id}`,
    };
  }, [enrollments]);

  if (authLoading || (loading && enrollments.length === 0)) {
    return (
      <StudentShell>
        <Skeleton className="h-32 w-full max-w-xl mb-8" />
        <Skeleton className="h-[300px] w-full rounded-xl" />
      </StudentShell>
    );
  }

  return (
    <StudentShell activeNav="/dashboard">
      {/* Hero Welcome — student_dashboard_bilingual_premium/code.html */}
      <section className="mb-stack-lg flex flex-col md:flex-row justify-between items-start md:items-end gap-stack-md">
        <div className="min-w-0">
          <h2 className="font-text-3xl text-text-3xl text-secondary mb-2 sm:font-text-hero sm:text-text-hero">
            Welcome back,
            <br />
            {firstName}
          </h2>
        </div>
        <div className="text-left md:text-right">
          <p className="font-text-sm text-text-sm text-on-surface-variant">Your progress</p>
          <p className="font-text-mono text-text-base text-primary">
            {enrollments.length} active course{enrollments.length !== 1 ? 's' : ''}
          </p>
        </div>
      </section>

      {error && (
        <Alert variant="destructive" className="mb-stack-md">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {fromCache && loading && (
        <p className="font-text-sm text-text-sm text-on-surface-variant mb-stack-md">
          Refreshing…
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-grid mb-stack-lg">
        {/* Continue Learning Hero Card */}
        <div className="lg:col-span-8 bg-surface-container relative overflow-hidden rounded-xl border border-surface-variant p-padding-card flex flex-col justify-between min-h-[300px]">
          <div className="absolute inset-0 bg-gradient-to-br from-surface-container-high to-surface opacity-50 z-0" />
          <div className="relative z-10 flex flex-col h-full justify-between">
            <div className="flex justify-between items-start">
              <span className="bg-surface-variant text-on-surface px-3 py-1 rounded-full font-text-xs text-text-xs border border-outline-variant flex items-center gap-1">
                <MaterialIcon name="play_circle" size={14} />
                {hero && hero.pct >= 100 ? 'Completed' : hero && hero.pct > 0 ? 'In Progress' : 'Get Started'}
              </span>
              <MaterialIcon name="menu_book" className="text-secondary" size={32} />
            </div>
            <div className="mt-8">
              {hero ? (
                <>
                  <p className="font-text-mono text-text-sm text-primary mb-1">{hero.module}</p>
                  <h3 className="font-text-3xl text-text-3xl text-on-surface mb-2">{hero.title}</h3>
                  <p className="font-text-base text-text-base text-on-surface-variant max-w-md mb-6">
                    {hero.description}
                  </p>
                  <div className="w-full bg-surface-variant rounded-full h-2 mb-2 border border-outline-variant overflow-hidden">
                    <div
                      className="bg-primary h-2 rounded-full relative"
                      style={{ width: `${hero.pct}%` }}
                    >
                      <div className="absolute right-0 top-0 bottom-0 w-4 bg-white opacity-20 animate-pulse" />
                    </div>
                  </div>
                  <div className="flex justify-between font-text-xs text-text-xs text-on-surface-variant mb-6">
                    <span>{hero.pct}% Completed</span>
                    <span>{stats.completed} course{stats.completed !== 1 ? 's' : ''} finished</span>
                  </div>
                  <Link
                    href={hero.href}
                    className="inline-flex w-full sm:w-auto justify-center bg-primary hover:bg-primary-fixed-dim !text-black font-text-base text-text-base font-semibold py-3 px-6 rounded-lg transition-colors items-center gap-2"
                  >
                    Resume Lesson
                    <MaterialIcon name="arrow_forward" size={20} />
                  </Link>
                </>
              ) : (
                <>
                  <h3 className="font-text-3xl text-text-3xl text-on-surface mb-2">Start learning</h3>
                  <p className="font-text-base text-text-base text-on-surface-variant mb-6">
                    Browse the catalog and enroll in your first course.
                  </p>
                  <Link
                    href="/courses"
                    className="inline-flex w-full sm:w-auto justify-center bg-primary hover:bg-primary-fixed-dim !text-black font-semibold py-3 px-6 rounded-lg items-center gap-2"
                  >
                    Explore Courses
                    <MaterialIcon name="arrow_forward" size={20} />
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Stats Sidebar */}
        <div className="lg:col-span-4 grid grid-cols-3 lg:flex lg:flex-col gap-2 sm:gap-gutter-grid">
          <StatCard icon="task_alt" label="Courses Completed" value={String(stats.completed)} tone="primary" />
          <StatCard icon="workspace_premium" label="Certificates" value={String(stats.certificates)} tone="secondary" />
          <StatCard icon="schedule" label="Enrollments" value={String(enrollments.length)} tone="tertiary" />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-grid mb-stack-lg">
        <LearningHeatmap data={heatmapData} loading={heatmapLoading} />

        <div className="bg-surface-container rounded-xl border border-surface-variant p-padding-card flex flex-col gap-4">
          <div className="flex justify-between items-center mb-2">
            <h3 className="font-text-xl text-text-xl text-on-surface">Recent Courses</h3>
            <Link href="/courses" className="font-text-sm text-text-sm text-primary hover:underline">
              View All
            </Link>
          </div>
          {enrollments.length === 0 ? (
            <p className="font-text-sm text-text-sm text-on-surface-variant">No courses yet.</p>
          ) : (
            enrollments.slice(0, 4).map((e, idx) => {
              const pct = Math.round(e.progress_percentage ?? 0);
              const href = e.last_lesson_id
                ? `/dashboard/course/${e.course_id}?lesson=${e.last_lesson_id}`
                : `/dashboard/course/${e.course_id}`;
              const icons = ['auto_stories', 'history_edu', 'menu_book', 'school'] as const;
              return (
                <Link
                  key={e.id}
                  href={href}
                  data-testid={`enrollment-card-${e.course_id}`}
                  className="flex items-center gap-4 p-3 rounded-lg hover:bg-surface-variant transition-colors border border-transparent hover:border-outline-variant cursor-pointer"
                >
                  <div className="w-12 h-12 rounded bg-surface-variant flex items-center justify-center text-on-surface">
                    <MaterialIcon name={icons[idx % icons.length]} size={22} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h4 className="font-text-base text-text-base text-on-surface font-semibold truncate">
                      {e.courses?.title ?? 'Course'}
                    </h4>
                    <p className="font-text-xs text-text-xs text-on-surface-variant truncate">
                      {e.last_lesson_title ?? 'Start learning'}
                    </p>
                  </div>
                  <span
                    className={`font-text-mono text-text-xs ${pct >= 100 ? 'text-secondary' : 'text-primary'}`}
                  >
                    {pct}%
                  </span>
                </Link>
              );
            })
          )}
        </div>
      </div>
    </StudentShell>
  );
}

function StatCard({
  icon,
  label,
  value,
  tone,
}: {
  icon: string;
  label: string;
  value: string;
  tone: 'primary' | 'secondary' | 'tertiary';
}) {
  const iconWrap = {
    primary: 'bg-primary-container/20 text-primary',
    secondary: 'bg-secondary-container/20 text-secondary',
    tertiary: 'bg-tertiary-container/20 text-tertiary',
  }[tone];

  return (
    <div className="bg-surface-container rounded-xl border border-surface-variant p-2 sm:p-padding-card flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-1 sm:gap-4 hover:border-outline-variant transition-colors text-center sm:text-left h-full">
      <div className={`w-8 h-8 sm:w-12 sm:h-12 rounded-full flex items-center justify-center shrink-0 ${iconWrap}`}>
        <MaterialIcon name={icon} filled size={16} className="sm:text-[24px]" />
      </div>
      <div className="min-w-0">
        <p className="font-text-[9px] sm:font-text-xs text-[9px] sm:text-xs text-on-surface-variant uppercase tracking-wider leading-tight">{label}</p>
        <p className="font-text-lg sm:font-text-2xl text-lg sm:text-2xl text-on-surface leading-none mt-0.5 sm:mt-1">{value}</p>
      </div>
    </div>
  );
}
