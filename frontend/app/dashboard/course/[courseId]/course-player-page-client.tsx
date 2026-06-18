'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { useRouter, useParams, useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { Course, Section, Lesson, Progress } from '@/lib/types';
import { CourseViewerSkeleton } from '@/components/lms/course-viewer-skeleton';
import { StudentShell } from '@/components/lms/student-shell';
import { ShellStatePanel } from '@/components/lms/shell-state-panel';
import { VideoPlayer } from '@/components/video-player';
import { LessonEngagement } from '@/components/lesson-engagement';
import { CourseViewerShell } from '@/components/lms/course-viewer-shell';
import {
  getEnrolledCourse,
  getStudentEnrollments,
  getEnrollmentProgress,
  markLessonComplete,
} from '@/lib/data-api';
import { subscribeToEnrollmentProgress } from '@/lib/realtime-subscriptions';
import { useSupabaseRealtimeToken } from '@/hooks/use-supabase-realtime-token';

export function CoursePlayerPageClient() {
  const { courseId } = useParams<{ courseId: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { isAuthenticated, loading: authLoading } = useAuth();
  const [course, setCourse] = useState<Course | null>(null);
  const [enrollment, setEnrollment] = useState<{ id: string } | null>(null);
  const [currentLesson, setCurrentLesson] = useState<Lesson | null>(null);
  const [progress, setProgress] = useState<Progress[]>([]);
  const [loading, setLoading] = useState(true);
  const [completeError, setCompleteError] = useState('');
  const [playbackSeconds, setPlaybackSeconds] = useState(0);
  const [seekToSeconds, setSeekToSeconds] = useState<number | null>(null);
  const [noteCaptureTimestamp, setNoteCaptureTimestamp] = useState<number | null>(null);
  const realtimeToken = useSupabaseRealtimeToken();

  const refreshProgress = useCallback(async (enrollmentId: string) => {
    try {
      const progressData = await getEnrollmentProgress(enrollmentId);
      setProgress(progressData);
    } catch {
      // ignore silent refresh errors
    }
  }, []);

  useEffect(() => {
    if (authLoading) return;

    if (!isAuthenticated) {
      router.push('/auth/login');
      return;
    }

    if (!courseId) return;

    const fetchCourseData = async () => {
      try {
        const enrollments = await getStudentEnrollments();
        const studentEnrollment = enrollments.find(
          (e) => e.course_id === courseId
        );

        if (!studentEnrollment) {
          router.push('/dashboard');
          return;
        }

        setEnrollment(studentEnrollment);

        const courseData = await getEnrolledCourse(courseId);
        setCourse(courseData);

        const progressData = await getEnrollmentProgress(studentEnrollment.id);
        setProgress(progressData);

        const orderedLessons = (courseData.sections ?? []).flatMap(
          (s) => s.lessons ?? []
        );
        const lessonFromUrl = searchParams.get('lesson');
        const resumeLesson =
          (lessonFromUrl && orderedLessons.find((l) => l.id === lessonFromUrl)) ||
          (studentEnrollment.last_lesson_id &&
            orderedLessons.find((l) => l.id === studentEnrollment.last_lesson_id)) ||
          orderedLessons[0];
        if (resumeLesson) {
          setCurrentLesson(resumeLesson);
        }
      } catch (error) {
        console.error('Error fetching course data:', error);
        router.push('/dashboard');
      } finally {
        setLoading(false);
      }
    };

    fetchCourseData();
  }, [isAuthenticated, authLoading, courseId, router, searchParams]);

  useEffect(() => {
    if (!enrollment?.id || !realtimeToken) return;

    const channel = subscribeToEnrollmentProgress(
      enrollment.id,
      realtimeToken,
      () => {
        void refreshProgress(enrollment.id);
      },
      'player'
    );

    return () => {
      channel?.unsubscribe();
    };
  }, [enrollment?.id, realtimeToken, refreshProgress]);

  const orderedLessons = useMemo(
    () => (course?.sections ?? []).flatMap((s: Section) => s.lessons ?? []),
    [course]
  );
  const nextLesson = useMemo(() => {
    if (!currentLesson) return null;
    const idx = orderedLessons.findIndex((l) => l.id === currentLesson.id);
    return idx >= 0 && idx < orderedLessons.length - 1
      ? orderedLessons[idx + 1]
      : null;
  }, [orderedLessons, currentLesson]);

  const currentSection = useMemo(
    () =>
      course?.sections?.find((s) =>
        (s.lessons ?? []).some((l) => l.id === currentLesson?.id)
      ) ?? null,
    [course, currentLesson]
  );

  useEffect(() => {
    setPlaybackSeconds(0);
  }, [currentLesson?.id]);

  const handleLessonComplete = async () => {
    if (!currentLesson || !enrollment) return;

    setCompleteError('');
    try {
      await markLessonComplete(enrollment.id, currentLesson.id);
      setProgress((prev) => {
        const existing = prev.find((p) => p.lesson_id === currentLesson.id);
        if (existing) {
          return prev.map((p) =>
            p.lesson_id === currentLesson.id ? { ...p, is_completed: true } : p
          );
        }
        return [
          ...prev,
          {
            lesson_id: currentLesson.id,
            enrollment_id: enrollment.id,
            is_completed: true,
          } as Progress,
        ];
      });
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : 'Could not mark lesson complete';
      setCompleteError(msg);
      console.error('Error marking lesson complete:', error);
    }
  };

  const handleLessonEnded = async () => {
    await handleLessonComplete();
    if (nextLesson) {
      setCurrentLesson(nextLesson);
    }
  };

  const handleLessonSelect = (lesson: Lesson) => {
    setCurrentLesson(lesson);
    const url = new URL(window.location.href);
    url.searchParams.set('lesson', lesson.id);
    window.history.replaceState(null, '', url.toString());
  };

  if (authLoading || loading) {
    return <CourseViewerSkeleton mode="student" />;
  }

  if (!course || !currentLesson) {
    return (
      <StudentShell activeNav="/dashboard">
        <ShellStatePanel
          tone="error"
          icon="error"
          title="Course not found"
          description="This course may have been removed or you no longer have access."
          actionHref="/dashboard"
          actionLabel="Back to dashboard"
        />
      </StudentShell>
    );
  }

  return (
    <CourseViewerShell
      course={course}
      courseId={courseId}
      currentLesson={currentLesson}
      currentSection={currentSection}
      onLessonSelect={handleLessonSelect}
      mode="student"
      backHref="/dashboard"
      backLabel="Back to dashboard"
      progress={progress}
      onMarkComplete={() => void handleLessonComplete()}
      completeError={completeError}
      playbackSeconds={playbackSeconds}
      onQuizPassed={() => void handleLessonComplete()}
      enrollmentId={enrollment?.id}
      realtimeToken={realtimeToken}
      onChapterSeek={(_lesson, startSeconds) => setSeekToSeconds(startSeconds)}
      noteCaptureTimestamp={noteCaptureTimestamp}
      onNoteCaptureConsumed={() => setNoteCaptureTimestamp(null)}
      onNotesSeek={(seconds) => setSeekToSeconds(seconds)}
      video={
        currentLesson.has_video ? (
          <VideoPlayer
            courseId={courseId}
            lessonId={currentLesson.id}
            title={currentLesson.title}
            variant="stitch"
            embedPath={`/student/courses/${courseId}/lessons/${currentLesson.id}/embed`}
            watchPath={`/student/courses/${courseId}/lessons/${currentLesson.id}/watch`}
            resumePath={`/student/courses/${courseId}/lessons/${currentLesson.id}/resume-position`}
            onEnded={() => void handleLessonEnded()}
            nextLessonTitle={nextLesson?.title ?? null}
            chapters={currentLesson.chapters ?? []}
            seekToSeconds={seekToSeconds}
            onSeekApplied={() => setSeekToSeconds(null)}
            onTimeUpdate={(t) => setPlaybackSeconds(t)}
            onAddNote={(timestamp) => setNoteCaptureTimestamp(timestamp)}
          />
        ) : (
          <div className="flex h-full items-center justify-center text-on-surface-variant">
            No video for this lesson yet
          </div>
        )
      }
      footer={
        <LessonEngagement courseId={courseId} lessonId={currentLesson.id} />
      }
    />
  );
}
