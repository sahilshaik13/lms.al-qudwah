'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useParams } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { Button } from '@/components/ui/button';
import { CourseViewerSkeleton } from '@/components/lms/course-viewer-skeleton';
import { AdminShell } from '@/components/lms/admin-shell';
import { ShellStatePanel } from '@/components/lms/shell-state-panel';
import { Badge } from '@/components/ui/badge';
import { VideoPlayer } from '@/components/video-player';
import { CourseViewerShell } from '@/components/lms/course-viewer-shell';
import { LessonAnalyticsPanel } from '@/components/lesson-analytics-panel';
import { AnalyticsTimeseriesSection } from '@/components/analytics-timeseries-section';
import { getAdminCourse } from '@/lib/data-api';
import { Course, Lesson } from '@/lib/types';
import { useLessonAnalytics } from '@/hooks/use-lesson-analytics';

interface PageProps {
  params: Promise<{ courseId: string }>;
}

function collectLessons(course: Course): Lesson[] {
  return course.sections?.flatMap((section) => section.lessons ?? []) ?? [];
}

export default function AdminCourseViewPage(_props: PageProps) {
  const { courseId } = useParams<{ courseId: string }>();
  const router = useRouter();
  const { isAuthenticated, user, loading: authLoading } = useAuth();

  const [course, setCourse] = useState<Course | null>(null);
  const [currentLesson, setCurrentLesson] = useState<Lesson | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [seekToSeconds, setSeekToSeconds] = useState<number | null>(null);

  const {
    analytics,
    loading: analyticsLoading,
    syncing: analyticsSyncing,
  } = useLessonAnalytics(courseId, currentLesson?.id, user?.id);

  const reloadCourse = useCallback(async () => {
    if (!courseId) return;
    const data = await getAdminCourse(courseId);
    setCourse(data);
    if (currentLesson) {
      const updated = collectLessons(data).find((l) => l.id === currentLesson.id);
      if (updated) setCurrentLesson(updated);
    }
  }, [courseId, currentLesson]);

  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated || user?.role !== 'admin') {
      router.push('/auth/login');
      return;
    }
    if (!courseId) return;

    getAdminCourse(courseId)
      .then((data) => {
        setCourse(data);
        const lessons = collectLessons(data);
        const first = lessons[0] ?? data.sections?.[0]?.lessons?.[0] ?? null;
        setCurrentLesson(first);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load course'))
      .finally(() => setLoading(false));
  }, [authLoading, isAuthenticated, user, courseId, router]);

  const currentSection = useMemo(
    () =>
      course?.sections?.find((s) =>
        (s.lessons ?? []).some((l) => l.id === currentLesson?.id)
      ) ?? null,
    [course, currentLesson]
  );

  if (authLoading || loading) {
    return <CourseViewerSkeleton mode="admin" />;
  }

  if (error || !course || !currentLesson) {
    return (
      <AdminShell pageTitle="Course preview" activeNav="/admin/courses">
        <ShellStatePanel
          tone="error"
          icon="error"
          title="Could not load course"
          description={error || 'Course not found'}
          actionHref="/admin/courses"
          actionLabel="Back to catalogue"
        />
      </AdminShell>
    );
  }

  return (
    <CourseViewerShell
      course={course}
      courseId={courseId}
      currentLesson={currentLesson}
      currentSection={currentSection}
      onLessonSelect={setCurrentLesson}
      onChapterSeek={(_lesson, startSeconds) => setSeekToSeconds(startSeconds)}
      mode="admin"
      backHref="/admin/courses"
      backLabel="Back to courses"
      headerActions={
        <div className="flex items-center gap-2">
          <Badge
            variant={course.status === 'published' ? 'default' : 'secondary'}
            className="hidden sm:inline-flex"
          >
            {course.status}
          </Badge>
          <Button variant="outline" size="sm" asChild>
            <Link href={`/admin/courses/${courseId}`}>Edit</Link>
          </Button>
        </div>
      }
      video={
        currentLesson.has_video || currentLesson.video_asset_id ? (
          <VideoPlayer
            courseId={courseId}
            lessonId={currentLesson.id}
            title={currentLesson.title}
            variant="stitch"
            embedPath={`/courses/admin/${courseId}/lessons/${currentLesson.id}/embed`}
            chapters={currentLesson.chapters ?? []}
            seekToSeconds={seekToSeconds}
            onSeekApplied={() => setSeekToSeconds(null)}
          />
        ) : (
          <div className="flex h-full items-center justify-center text-on-surface-variant">
            No video for this lesson yet
          </div>
        )
      }
      onLessonContentSaved={() => void reloadCourse()}
      footer={
        <div className="space-y-8 pt-4 border-t border-surface-variant">
          <AnalyticsTimeseriesSection
            scope={{ type: 'course', courseId }}
            title="Course trends over time"
            compact
            instructorId={user?.id}
          />
          <LessonAnalyticsPanel
            analytics={analytics}
            loading={analyticsLoading}
            syncing={analyticsSyncing}
            courseId={courseId}
            lessonId={currentLesson.id}
            instructorId={user?.id}
          />
        </div>
      }
    />
  );
}
