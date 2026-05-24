'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { Course, Section } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Header } from '@/components/header';
import { Alert, AlertDescription } from '@/components/ui/alert';
import axios from 'axios';
import { loadStripe } from '@/lib/stripe';

interface CourseDetailPageProps {
  params: {
    id: string;
  };
}

export default function CourseDetailPage({ params }: CourseDetailPageProps) {
  const router = useRouter();
  const { isAuthenticated, user } = useAuth();
  const [course, setCourse] = useState<Course | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isEnrolled, setIsEnrolled] = useState(false);
  const [checkingEnrollment, setCheckingEnrollment] = useState(false);
  const [processing, setProcessing] = useState(false);

  useEffect(() => {
    const fetchCourse = async () => {
      try {
        const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api';
        const response = await axios.get(`${API_BASE_URL}/courses/${params.id}`);
        setCourse(response.data);
      } catch (err: any) {
        setError('Failed to load course');
        console.error('[v0] Error fetching course:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchCourse();
  }, [params.id]);

  useEffect(() => {
    if (isAuthenticated && user && course) {
      checkEnrollment();
    }
  }, [isAuthenticated, user, course]);

  const checkEnrollment = async () => {
    if (!user) return;
    
    setCheckingEnrollment(true);
    try {
      const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api';
      const response = await axios.get(`${API_BASE_URL}/student/enrollments/${user.id}`);
      const enrolledCourseIds = response.data.map((e: any) => e.course_id);
      setIsEnrolled(enrolledCourseIds.includes(params.id));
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
      const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api';
      
      if (course.price === 0) {
        // Free course - create enrollment directly
        await axios.post(`${API_BASE_URL}/student/enrollments`, {
          student_id: user?.id,
          course_id: course.id,
        });
        setIsEnrolled(true);
      } else {
        // Paid course - redirect to Stripe
        const response = await axios.post(`${API_BASE_URL}/payments/checkout`, {
          courseId: course.id,
          studentId: user?.id,
          courseName: course.title,
          coursePrice: course.price,
        });

        const stripe = await loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY!);
        if (stripe && response.data.sessionId) {
          stripe.redirectToCheckout({ sessionId: response.data.sessionId });
        }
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
                  {course.is_subscription ? (
                    <span className="text-blue-600">${course.price}<span className="text-sm">/mo</span></span>
                  ) : course.price === 0 ? (
                    <span className="text-green-600">Free</span>
                  ) : (
                    <span>${course.price}</span>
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
    </div>
  );
}
