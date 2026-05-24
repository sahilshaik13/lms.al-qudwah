'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { Course, Section, Lesson, Progress } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Header } from '@/components/header';
import { Badge } from '@/components/ui/badge';
import { CheckCircle2, Circle } from 'lucide-react';
import axios from 'axios';

interface CoursePlayerPageProps {
  params: {
    courseId: string;
  };
}

export default function CoursePlayerPage({ params }: CoursePlayerPageProps) {
  const router = useRouter();
  const { isAuthenticated, user, loading: authLoading } = useAuth();
  const [course, setCourse] = useState<Course | null>(null);
  const [enrollment, setEnrollment] = useState<any>(null);
  const [currentLesson, setCurrentLesson] = useState<Lesson | null>(null);
  const [progress, setProgress] = useState<Progress[]>([]);
  const [loading, setLoading] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(true);

  const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api';

  useEffect(() => {
    if (authLoading) return;

    if (!isAuthenticated) {
      router.push('/auth/login');
      return;
    }

    const fetchCourseData = async () => {
      try {
        // Fetch course
        const courseRes = await axios.get(`${API_BASE_URL}/courses/${params.courseId}`);
        setCourse(courseRes.data);

        // Fetch enrollment
        const enrollmentsRes = await axios.get(`${API_BASE_URL}/student/enrollments/${user?.id}`);
        const studentEnrollment = enrollmentsRes.data.find(
          (e: any) => e.course_id === params.courseId
        );

        if (!studentEnrollment) {
          router.push('/dashboard');
          return;
        }

        setEnrollment(studentEnrollment);

        // Fetch progress
        const progressRes = await axios.get(
          `${API_BASE_URL}/enrollments/${studentEnrollment.id}/progress`
        );
        setProgress(progressRes.data.progress || []);

        // Set first lesson as current
        if (courseRes.data.sections && courseRes.data.sections.length > 0) {
          const firstLesson = courseRes.data.sections[0].lessons?.[0];
          if (firstLesson) {
            setCurrentLesson(firstLesson);
          }
        }
      } catch (error) {
        console.error('[v0] Error fetching course data:', error);
        router.push('/dashboard');
      } finally {
        setLoading(false);
      }
    };

    fetchCourseData();
  }, [isAuthenticated, authLoading, user, params.courseId, router]);

  const handleLessonComplete = async () => {
    if (!currentLesson || !enrollment) return;

    try {
      await axios.post(`${API_BASE_URL}/progress/complete`, {
        enrollment_id: enrollment.id,
        lesson_id: currentLesson.id,
      });

      setProgress((prev) =>
        prev.some((p) => p.lesson_id === currentLesson.id)
          ? prev
          : [...prev, { lesson_id: currentLesson.id } as Progress]
      );
    } catch (error) {
      console.error('[v0] Error marking lesson complete:', error);
    }
  };

  const extractYouTubeId = (url: string) => {
    const match = url?.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
    return match ? match[1] : null;
  };

  const isLessonCompleted = (lessonId: string) => {
    return progress.some((p) => p.lesson_id === lessonId && p.is_completed);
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

  const youtubeId = extractYouTubeId(currentLesson.youtube_url);
  const totalLessons = course.sections?.reduce((sum, s) => sum + (s.lessons?.length || 0), 0) || 0;
  const completedLessons = progress.filter((p) => p.is_completed).length;

  return (
    <div className="min-h-screen bg-background">
      <Header />

      <main className="flex h-[calc(100vh-56px)]">
        {/* Video Player */}
        <div className="flex-1 flex flex-col bg-black">
          <div className="flex-1 flex items-center justify-center bg-black">
            {youtubeId ? (
              <iframe
                width="100%"
                height="100%"
                src={`https://www.youtube.com/embed/${youtubeId}`}
                title={currentLesson.title}
                frameBorder="0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                style={{ display: 'block' }}
              />
            ) : (
              <div className="text-white text-center">
                <p>Video URL not available</p>
              </div>
            )}
          </div>

          {/* Video Info & Actions */}
          <div className="bg-card border-t border-border p-6">
            <div className="space-y-4">
              <div>
                <h2 className="text-2xl font-bold mb-2">{currentLesson.title}</h2>
                <p className="text-muted-foreground">{currentLesson.description}</p>
              </div>

              <div className="flex items-center gap-4">
                <Button
                  onClick={handleLessonComplete}
                  className="bg-green-600 hover:bg-green-700"
                >
                  {isLessonCompleted(currentLesson.id) ? '✓ Completed' : 'Mark as Complete'}
                </Button>

                <div className="text-sm text-muted-foreground">
                  {completedLessons} of {totalLessons} lessons completed
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Sidebar */}
        <div
          className={`w-80 border-l border-border bg-card overflow-y-auto transition-all ${
            sidebarOpen ? 'block' : 'hidden'
          }`}
        >
          <div className="sticky top-0 bg-card border-b border-border p-4 space-y-2">
            <h3 className="font-bold text-lg">{course.title}</h3>
            <div className="text-sm text-muted-foreground">
              {completedLessons} / {totalLessons} lessons
            </div>
            <div className="w-full bg-muted h-2 rounded-full overflow-hidden">
              <div
                className="h-full bg-green-600 transition-all"
                style={{ width: `${(completedLessons / totalLessons) * 100}%` }}
              />
            </div>
          </div>

          <div className="p-4 space-y-4">
            {course.sections?.map((section: Section) => (
              <div key={section.id}>
                <h4 className="font-semibold text-sm mb-3 px-2">{section.title}</h4>
                <div className="space-y-2">
                  {section.lessons?.map((lesson: Lesson) => (
                    <button
                      key={lesson.id}
                      onClick={() => setCurrentLesson(lesson)}
                      className={`w-full text-left p-2 rounded-lg text-sm transition-colors ${
                        currentLesson.id === lesson.id
                          ? 'bg-blue-600 text-white'
                          : 'hover:bg-muted'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        {isLessonCompleted(lesson.id) ? (
                          <CheckCircle2 className="w-4 h-4 text-green-600 flex-shrink-0" />
                        ) : (
                          <Circle className="w-4 h-4 text-muted-foreground flex-shrink-0" />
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
