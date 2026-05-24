'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Header } from '@/components/header';
import { Users, BookOpen, DollarSign } from 'lucide-react';
import axios from 'axios';

interface Analytics {
  totalCourses: number;
  totalStudents: number;
  totalRevenue: number;
}

export default function AdminDashboardPage() {
  const router = useRouter();
  const { isAuthenticated, user, loading: authLoading } = useAuth();
  const [analytics, setAnalytics] = useState<Analytics>({
    totalCourses: 0,
    totalStudents: 0,
    totalRevenue: 0,
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (authLoading) return;

    if (!isAuthenticated || user?.role !== 'admin') {
      router.push('/');
      return;
    }

    const fetchAnalytics = async () => {
      try {
        const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api';
        const response = await axios.get(`${API_BASE_URL}/admin/analytics/${user?.id}`);
        setAnalytics(response.data);
      } catch (error) {
        console.error('[v0] Error fetching analytics:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchAnalytics();
  }, [isAuthenticated, authLoading, user, router]);

  if (authLoading || loading) {
    return (
      <div className="min-h-screen bg-background">
        <Header />
        <main className="container mx-auto max-w-screen-2xl px-4 py-12">
          <div className="space-y-6">
            <Skeleton className="w-48 h-8" />
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[...Array(3)].map((_, i) => (
                <Skeleton key={i} className="h-40" />
              ))}
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Header />

      <main className="container mx-auto max-w-screen-2xl px-4 py-12">
        <div className="space-y-8">
          <div className="space-y-2">
            <h1 className="text-4xl font-bold tracking-tight">Admin Dashboard</h1>
            <p className="text-lg text-muted-foreground">
              Manage your courses and view analytics.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <Card className="p-6 space-y-2">
              <div className="flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-blue-600" />
                <span className="text-sm font-medium text-muted-foreground">Total Courses</span>
              </div>
              <div className="text-3xl font-bold">{analytics.totalCourses}</div>
            </Card>

            <Card className="p-6 space-y-2">
              <div className="flex items-center gap-2">
                <Users className="w-5 h-5 text-cyan-600" />
                <span className="text-sm font-medium text-muted-foreground">Total Students</span>
              </div>
              <div className="text-3xl font-bold">{analytics.totalStudents}</div>
            </Card>

            <Card className="p-6 space-y-2">
              <div className="flex items-center gap-2">
                <DollarSign className="w-5 h-5 text-green-600" />
                <span className="text-sm font-medium text-muted-foreground">Total Revenue</span>
              </div>
              <div className="text-3xl font-bold">${analytics.totalRevenue.toFixed(2)}</div>
            </Card>
          </div>

          <div className="space-y-4">
            <div className="flex gap-4">
              <Button asChild className="bg-blue-600 hover:bg-blue-700">
                <Link href="/admin/courses">Manage Courses</Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/admin/create-course">Create New Course</Link>
              </Button>
            </div>
          </div>

          <Card className="p-6">
            <div className="space-y-4">
              <h2 className="text-xl font-bold">Getting Started</h2>
              <ol className="space-y-2 text-sm text-muted-foreground list-decimal list-inside">
                <li>Create courses in the &quot;Create New Course&quot; section</li>
                <li>Add sections to organize your course content</li>
                <li>Add lessons with YouTube video URLs (unlisted videos recommended)</li>
                <li>Publish your course to make it visible to students</li>
                <li>Monitor student progress and revenue in the dashboard</li>
              </ol>
            </div>
          </Card>
        </div>
      </main>
    </div>
  );
}
