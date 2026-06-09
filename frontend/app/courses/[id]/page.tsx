'use client';

import { useState, useEffect } from 'react';
import { useRouter, useParams, useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { Course, Section } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Header } from '@/components/header';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { VideoPlayer } from '@/components/video-player';
import { Play } from 'lucide-react';
import {
  getCourse,
  getStudentEnrollments,
  createEnrollment,
} from '@/lib/data-api';
import { formatPriceDisplay, isFreePrice } from '@/lib/price';

interface CourseDetailPageProps {
  params: Promise<{ id: string }>;
}

export default function CourseDetailPage(_props: CourseDetailPageProps) {
  const { id: courseId } = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const isCatalogPreview = searchParams.get('preview') === '1';
  const router = useRouter();
  const { isAuthenticated, user, loading: authLoading } = useAuth();
  const [course, setCourse] = useState<Course | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isEnrolled, setIsEnrolled] = useState(false);
  const [checkingEnrollment, setCheckingEnrollment] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [previewLesson, setPreviewLesson] = useState<{ id: string; title: string } | null>(null);

  useEffect(() => {
    if (authLoading) return;
    if (isAuthenticated && user?.role === 'admin' && courseId && !isCatalogPreview) {
      router.replace(`/admin/courses/${courseId}/view`);
    }
  }, [authLoading, isAuthenticated, user, courseId, router, isCatalogPreview]);

  useEffect(() => {
    const fetchCourse = async () => {
      try {
        const data = await getCourse(courseId);
        setCourse(data);
      } catch (err: any) {
        setError('Failed to load course');
        console.error('[v0] Error fetching course:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchCourse();
  }, [courseId]);

  useEffect(() => {
    if (isAuthenticated && user && course) {
      checkEnrollment();
    }
  }, [isAuthenticated, user, course]);

  const checkEnrollment = async () => {
    if (!user) return;
    
    setCheckingEnrollment(true);
    try {
      const enrollments = await getStudentEnrollments();
      const enrolledCourseIds = enrollments.map((e) => e.course_id);
      setIsEnrolled(enrolledCourseIds.includes(courseId));
    } catch (err) {
      console.error('[v0] Error checking enrollment:', err);
    } finally {
      setCheckingEnrollment(false);
    }
  };

  const handleEnroll = async () => {
    if (!isAuthenticated) {
      router.push('/auth/signup');
      return;
    }

    if (!course || processing) return;

    setProcessing(true);
    try {
      if (isFreePrice(course.price)) {
        await createEnrollment(course.id);
        setIsEnrolled(true);
      } else {
        setError('Paid courses require payment setup. Contact support to enroll.');
      }
    } catch (err) {
      setError('Failed to enroll in course');
      console.error('[v0] Error enrolling:', err);
    } finally {
      setProcessing(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background">
        <Header />
        <main className="container mx-auto max-w-screen-2xl px-4 py-12">
          <div className="space-y-6">
            <Skeleton className="w-full h-10" />
            <Skeleton className="w-full h-96" />
          </div>
        </main>
      </div>
    );
  }

  if (!course) {
    return (
      <div className="min-h-screen bg-background">
        <Header />
        <main className="container mx-auto max-w-screen-2xl px-4 py-12">
          <Alert variant="destructive">
            <AlertDescription>Course not found</AlertDescription>
          </Alert>
        </main>
      </div>
    );
  }

  const totalLessons = course.sections?.reduce((sum, s) => sum + (s.lessons?.length || 0), 0) || 0;

  return (
    <div className="min-h-screen bg-background">
      <Header />

      <main className="container mx-auto max-w-screen-2xl px-4 py-12">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Course Content */}
          <div className="lg:col-span-2 space-y-8">
            <div className="space-y-4">
              <h1 className="text-4xl font-bold tracking-tight">{course.title}</h1>
              <p className="text-lg text-muted-foreground">{course.description}</p>
            </div>

            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            {/* Course Curriculum */}
            <div className="space-y-4">
              <h2 className="text-2xl font-bold">Curriculum</h2>
              <div className="space-y-3">
                {course.sections?.map((section: Section) => (
                  <Card key={section.id} className="p-4">
                    <h3 className="font-semibold mb-3">{section.title}</h3>
                    <ul className="space-y-2">
                      {section.lessons?.map((lesson: any) => (
                        <li
                          key={lesson.id}
                          className="flex items-center gap-3 text-sm text-muted-foreground"
                        >
                          <div className="w-5 h-5 rounded-full border border-border flex items-center justify-center">
                            <span className="text-xs">▶</span>
                          </div>
                          <span>{lesson.title}</span>
                          {lesson.is_preview && lesson.has_video && (
                            <button
                              type="button"
                              onClick={() => setPreviewLesson({ id: lesson.id, title: lesson.title })}
                              className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
                              data-testid={`preview-lesson-${lesson.id}`}
                            >
                              <Play className="h-3 w-3" /> Preview
                            </button>
                          )}
                          {lesson.duration_minutes && (
                            <span className="ml-auto text-xs">
                              {lesson.duration_minutes} min
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </Card>
                ))}
              </div>
            </div>
          </div>

          {/* Sidebar */}
          <div className="lg:col-span-1">
            <Card className="sticky top-24 p-6 space-y-4">
              <div className="bg-gradient-to-br from-blue-500 to-cyan-600 rounded-lg h-40 flex items-center justify-center text-white font-semibold">
                {course.thumbnail_url ? (
                  <img
                    src={course.thumbnail_url}
                    alt={course.title}
                    className="w-full h-full object-cover rounded-lg"
                  />
                ) : (
                  course.title
                )}
              </div>

              <div className="space-y-2">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Lessons</span>
                  <span className="font-semibold">{totalLessons}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Level</span>
                  <span className="font-semibold">Beginner</span>
                </div>
              </div>

              <div className="border-t border-border pt-4">
                <div className="text-3xl font-bold mb-4">
                  {isFreePrice(course.price) ? (
                    <span className="text-green-600">Free</span>
                  ) : course.is_subscription ? (
                    <span className="text-blue-600">
                      ${formatPriceDisplay(course.price)}
                      <span className="text-sm">/mo</span>
                    </span>
                  ) : (
                    <span>${formatPriceDisplay(course.price)}</span>
                  )}
                </div>

                {isEnrolled ? (
                  <Button
                    asChild
                    className="w-full bg-green-600 hover:bg-green-700"
                  >
                    <a href={`/dashboard`}>Go to Course</a>
                  </Button>
                ) : (
                  <Button
                    onClick={handleEnroll}
                    className="w-full bg-blue-600 hover:bg-blue-700"
                    disabled={processing || checkingEnrollment}
                  >
                    {processing ? 'Processing...' : checkingEnrollment ? 'Checking...' : 'Enroll Now'}
                  </Button>
                )}
              </div>
            </Card>
          </div>
        </div>
      </main>

      <Dialog open={!!previewLesson} onOpenChange={(open) => !open && setPreviewLesson(null)}>
        <DialogContent className="max-w-3xl p-0 overflow-hidden">
          <DialogHeader className="px-6 pt-6">
            <DialogTitle data-testid="preview-dialog-title">
              Preview: {previewLesson?.title}
            </DialogTitle>
          </DialogHeader>
          <div className="aspect-video w-full bg-black">
            {previewLesson && (
              <VideoPlayer
                courseId={courseId}
                lessonId={previewLesson.id}
                title={previewLesson.title}
                embedPath={`/courses/public/${courseId}/lessons/${previewLesson.id}/preview-embed`}
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
