'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useParams } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { Header } from '@/components/header';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { VideoPlayer } from '@/components/video-player';
import { LessonAnalyticsPanel } from '@/components/lesson-analytics-panel';
import { AnalyticsTimeseriesSection } from '@/components/analytics-timeseries-section';
import { getAdminCourse } from '@/lib/data-api';
import { Course, Lesson } from '@/lib/types';
import { useLessonAnalytics } from '@/hooks/use-lesson-analytics';

interface PageProps {
  params: Promise<{ courseId: string }>;
}

function collectLessons(course: Course): Lesson[] {
  const all =
    course.sections?.flatMap((section) => section.lessons ?? []) ?? [];
  return all.filter((lesson) => lesson.video_asset_id || lesson.has_video);
}

export default function AdminCourseViewPage(_props: PageProps) {
  const { courseId } = useParams<{ courseId: string }>();
  const router = useRouter();
  const { isAuthenticated, user, loading: authLoading } = useAuth();

  const [course, setCourse] = useState<Course | null>(null);
  const [currentLesson, setCurrentLesson] = useState<Lesson | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const {
    analytics,
    loading: analyticsLoading,
    syncing: analyticsSyncing,
  } = useLessonAnalytics(courseId, currentLesson?.id, user?.id);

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

  if (authLoading || loading) {
    return (
      <div className="min-h-screen bg-background">
        <Header />
        <main className="container mx-auto max-w-screen-2xl px-4 py-12">
          <Skeleton className="h-10 w-64" />
        </main>
      </div>
    );
  }

  if (error || !course) {
    return (
      <div className="min-h-screen bg-background">
        <Header />
        <main className="container mx-auto px-4 py-12">
          <Card className="p-6">{error || 'Course not found'}</Card>
        </main>
      </div>
    );
  }

  const lessons = collectLessons(course);
  const isPlaylist = (course.video_mode ?? 'single') === 'playlist';

  return (
    <div className="min-h-screen bg-background">
      <Header />

      <main className="container mx-auto max-w-screen-2xl space-y-8 px-4 py-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-3xl font-bold">{course.title}</h1>
              <Badge variant={course.status === 'published' ? 'default' : 'secondary'}>
                {course.status}
              </Badge>
            </div>
            <p className="text-muted-foreground">
              Preview video and view student engagement analytics (stored in Supabase Storage).
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <Link href="/admin/courses">Back</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href={`/admin/courses/${courseId}`}>Edit Course</Link>
            </Button>
          </div>
        </div>

        <div className="grid gap-8 lg:grid-cols-[1fr_320px]">
          <div className="space-y-6">
            <Card className="overflow-hidden">
              <div className="aspect-video bg-black">
                {currentLesson ? (
                  <VideoPlayer
                    courseId={courseId}
                    lessonId={currentLesson.id}
                    title={currentLesson.title}
                    embedPath={`/courses/admin/${courseId}/lessons/${currentLesson.id}/embed`}
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-white">
                    No video in this course yet
                  </div>
                )}
              </div>
              {currentLesson && (
                <div className="border-t p-4">
                  <h2 className="text-xl font-semibold">{currentLesson.title}</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Course player uses LMS-hosted playback URLs and tracks watch activity for
                    analytics below.
                  </p>
                </div>
              )}
            </Card>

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
              lessonId={currentLesson?.id}
              instructorId={user?.id}
            />
          </div>

          {isPlaylist && lessons.length > 1 && (
            <Card className="h-fit p-4">
              <h3 className="mb-3 font-semibold">Playlist</h3>
              <ul className="space-y-1">
                {lessons.map((lesson) => (
                  <li key={lesson.id}>
                    <button
                      type="button"
                      onClick={() => setCurrentLesson(lesson)}
                      className={`w-full rounded-md px-3 py-2 text-left text-sm transition-colors ${
                        currentLesson?.id === lesson.id
                          ? 'bg-blue-600 text-white'
                          : 'hover:bg-muted'
                      }`}
                    >
                      {lesson.title}
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </main>
    </div>
  );
}
