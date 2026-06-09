'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Header } from '@/components/header';
import { usePublicCourses } from '@/hooks/use-public-courses';
import { formatPriceDisplay, isFreePrice } from '@/lib/price';

export default function CoursesPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isCatalogPreview = searchParams.get('preview') === '1';
  const { isAuthenticated, user, loading: authLoading } = useAuth();
  const { courses, loading, syncing } = usePublicCourses();
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    if (authLoading) return;
    if (isAuthenticated && user?.role === 'admin' && !isCatalogPreview) {
      router.replace('/admin/courses');
    }
  }, [authLoading, isAuthenticated, user, router, isCatalogPreview]);

  const filteredCourses = courses.filter((course) =>
    course.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
    course.description?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-background">
      <Header />

      <main className="container mx-auto max-w-screen-2xl px-4 py-12">
        <div className="space-y-8">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-4xl font-bold tracking-tight">Courses</h1>
              {syncing && (
                <span className="text-xs text-muted-foreground">Updating…</span>
              )}
            </div>
            <p className="text-lg text-muted-foreground">
              Explore our collection of courses and start learning today.
            </p>
          </div>

          <div className="w-full max-w-sm">
            <Input
              type="search"
              placeholder="Search courses..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full"
            />
          </div>

          {loading && courses.length === 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {[...Array(6)].map((_, i) => (
                <Card key={i} className="h-80 p-4">
                  <Skeleton className="w-full h-32 rounded-lg mb-4" />
                  <Skeleton className="w-full h-4 mb-2" />
                  <Skeleton className="w-3/4 h-4" />
                </Card>
              ))}
            </div>
          ) : (
            <>
              {filteredCourses.length === 0 ? (
                <div className="text-center py-12">
                  <p className="text-lg text-muted-foreground">No courses found</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {filteredCourses.map((course) => (
                    <Link key={course.id} href={`/courses/${course.id}`}>
                      <Card className="group overflow-hidden hover:shadow-lg transition-shadow h-full cursor-pointer">
                        <div className="relative h-40 bg-gradient-to-br from-blue-500 to-cyan-600 overflow-hidden">
                          {course.thumbnail_url ? (
                            <img
                              src={course.thumbnail_url}
                              alt={course.title}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-white text-sm font-medium">
                              {course.title}
                            </div>
                          )}
                        </div>

                        <div className="p-4 space-y-3">
                          <div className="space-y-1">
                            <h3 className="font-semibold text-lg group-hover:text-blue-600 transition-colors">
                              {course.title}
                            </h3>
                            <p className="text-sm text-muted-foreground line-clamp-2">
                              {course.description}
                            </p>
                          </div>

                          <div className="pt-2 border-t border-border flex items-center justify-between">
                            <div className="font-bold text-lg">
                              {isFreePrice(course.price) ? (
                                <span className="text-green-600">Free</span>
                              ) : course.is_subscription ? (
                                <span className="text-blue-600">${formatPriceDisplay(course.price)}/mo</span>
                              ) : (
                                <span>${formatPriceDisplay(course.price)}</span>
                              )}
                            </div>
                            <Button size="sm" className="bg-blue-600 hover:bg-blue-700">
                              {isAuthenticated ? 'View' : 'Learn More'}
                            </Button>
                          </div>
                        </div>
                      </Card>
                    </Link>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
