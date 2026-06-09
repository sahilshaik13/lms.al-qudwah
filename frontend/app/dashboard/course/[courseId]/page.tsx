'use client';

import { useState, useEffect, useMemo } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { Course, Section, Lesson, Progress } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Header } from '@/components/header';
import { VideoPlayer } from '@/components/video-player';
import { LessonEngagement } from '@/components/lesson-engagement';
import { CheckCircle2, Circle } from 'lucide-react';
import {
  getEnrolledCourse,
  getStudentEnrollments,
  getEnrollmentProgress,
  markLessonComplete,
} from '@/lib/data-api';

interface CoursePlayerPageProps {
  params: Promise<{ courseId: string }>;
}

export default function CoursePlayerPage(_props: CoursePlayerPageProps) {
  const { courseId } = useParams<{ courseId: string }>();
  const router = useRouter();
  const { isAuthenticated, loading: authLoading } = useAuth();
  const [course, setCourse] = useState<Course | null>(null);
  const [enrollment, setEnrollment] = useState<{ id: string } | null>(null);
  const [currentLesson, setCurrentLesson] = useState<Lesson | null>(null);
  const [progress, setProgress] = useState<Progress[]>([]);
  const [loading, setLoading] = useState(true);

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
        // Continue where you left off: resume the last watched lesson, else first.
        const resumeLesson =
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
  }, [isAuthenticated, authLoading, courseId, router]);

  const handleLessonComplete = async () => {
    if (!currentLesson || !enrollment) return;

    try {
      await markLessonComplete(enrollment.id, currentLesson.id);
      setProgress((prev) =>
        prev.some((p) => p.lesson_id === currentLesson.id)
          ? prev
          : [...prev, { lesson_id: currentLesson.id, is_completed: true } as Progress]
      );
    } catch (error) {
      console.error('Error marking lesson complete:', error);
    }
  };

  const isLessonCompleted = (lessonId: string) => {
    return progress.some((p) => p.lesson_id === lessonId && p.is_completed);
  };

  // Flat, ordered lesson list — powers auto-advance "next lesson".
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

  const handleLessonEnded = async () => {
    await handleLessonComplete();
    if (nextLesson) {
      setCurrentLesson(nextLesson);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="min-h-screen bg-background">
        <Header />
        <main className="container mx-auto max-w-screen-2xl px-4 py-12">
          <Skeleton className="w-full h-96" />
        </main>
      </div>
    );
  }

  if (!course || !currentLesson) {
    return (
      <div className="min-h-screen bg-background">
        <Header />
        <main className="container mx-auto max-w-screen-2xl px-4 py-12">
          <Card className="p-6">Course not found</Card>
        </main>
      </div>
    );
  }

  const totalLessons =
    course.sections?.reduce((sum, s) => sum + (s.lessons?.length || 0), 0) || 0;
  const completedLessons = progress.filter((p) => p.is_completed).length;

  return (
    <div className="min-h-screen bg-background">
      <Header />

      <main className="flex h-[calc(100vh-56px)]">
        <div className="flex flex-1 flex-col bg-black">
          <div className="flex flex-1 items-center justify-center bg-black">
            {currentLesson.has_video ? (
              <VideoPlayer
                courseId={courseId}
                lessonId={currentLesson.id}
                title={currentLesson.title}
                embedPath={`/student/courses/${courseId}/lessons/${currentLesson.id}/embed`}
                watchPath={`/student/courses/${courseId}/lessons/${currentLesson.id}/watch`}
                resumePath={`/student/courses/${courseId}/lessons/${currentLesson.id}/resume-position`}
                onEnded={handleLessonEnded}
                nextLessonTitle={nextLesson?.title ?? null}
              />
            ) : (
              <div className="text-center text-white">
                <p>No video for this lesson yet</p>
              </div>
            )}
          </div>

          <div className="border-t border-border bg-card p-6">
            <div className="space-y-4">
              <div>
                <h2 className="mb-2 text-2xl font-bold">{currentLesson.title}</h2>
                <p className="text-muted-foreground">{currentLesson.description}</p>
              </div>

              <div className="flex items-center gap-4">
                <Button
                  onClick={handleLessonComplete}
                  className="bg-green-600 hover:bg-green-700"
                  data-testid="mark-complete-button"
                >
                  {isLessonCompleted(currentLesson.id) ? '✓ Completed' : 'Mark as Complete'}
                </Button>
                <div className="text-sm text-muted-foreground">
                  {completedLessons} of {totalLessons} lessons completed
                </div>
              </div>

              <LessonEngagement courseId={courseId} lessonId={currentLesson.id} />
            </div>
          </div>
        </div>

        <div className="w-80 overflow-y-auto border-l border-border bg-card">
          <div className="sticky top-0 space-y-2 border-b border-border bg-card p-4">
            <h3 className="text-lg font-bold">{course.title}</h3>
            <div className="text-sm text-muted-foreground">
              {completedLessons} / {totalLessons} lessons
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full bg-green-600 transition-all"
                style={{
                  width: `${totalLessons ? (completedLessons / totalLessons) * 100 : 0}%`,
                }}
              />
            </div>
          </div>

          <div className="space-y-4 p-4">
            {course.sections?.map((section: Section) => (
              <div key={section.id}>
                {(course.sections?.length ?? 0) > 1 && (
                  <h4 className="mb-3 px-2 text-sm font-semibold">{section.title}</h4>
                )}
                <div className="space-y-2">
                  {section.lessons?.map((lesson: Lesson) => (
                    <button
                      key={lesson.id}
                      type="button"
                      onClick={() => setCurrentLesson(lesson)}
                      data-testid={`lesson-item-${lesson.id}`}
                      className={`w-full rounded-lg p-2 text-left text-sm transition-colors ${
                        currentLesson.id === lesson.id
                          ? 'bg-blue-600 text-white'
                          : 'hover:bg-muted'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        {isLessonCompleted(lesson.id) ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-green-600" />
                        ) : (
                          <Circle className="h-4 w-4 shrink-0 text-muted-foreground" />
                        )}
                        <span className="flex-1 truncate">{lesson.title}</span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
