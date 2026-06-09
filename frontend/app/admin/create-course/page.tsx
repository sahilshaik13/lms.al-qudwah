'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { Header } from '@/components/header';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  CourseVideoEditor,
  emptyContentDraft,
  validateContentDraft,
  type CourseContentDraft,
} from '@/components/course-video-editor';
import { CourseThumbnailUpload } from '@/components/course-thumbnail-upload';
import { createCourseWithContent, uploadCourseThumbnail } from '@/lib/data-api';
import { invalidateAdminCoursesCache, invalidatePublicCoursesCache } from '@/lib/courses-supabase';
import { invalidateAdminAnalyticsCache } from '@/lib/admin-analytics-cache';
import { formatPriceForInput, parsePriceForApi } from '@/lib/price';
import {
  clearCreateCourseDraft,
  readCreateCourseDraft,
  refreshDraftVideoStatuses,
  writeCreateCourseDraft,
} from '@/lib/create-course-draft';

import { Skeleton } from '@/components/ui/skeleton';

export default function CreateCoursePage() {
  const router = useRouter();
  const { isAuthenticated, user, loading: authLoading } = useAuth();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [thumbnailFile, setThumbnailFile] = useState<File | null>(null);
  const [content, setContent] = useState<CourseContentDraft>(emptyContentDraft());
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [draftRestored, setDraftRestored] = useState(false);
  const [hydratingDraft, setHydratingDraft] = useState(true);
  const draftHydratedRef = useRef(false);
  const draftDiscardedRef = useRef(false);

  const handleCancel = () => {
    draftDiscardedRef.current = true;
    if (user?.id) {
      clearCreateCourseDraft(user.id);
    }
    router.push('/admin/courses');
  };

  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated || user?.role !== 'admin') {
      router.push('/auth/login?redirect=/admin/create-course');
    }
  }, [authLoading, isAuthenticated, user, router]);

  useEffect(() => {
    if (!user?.id || draftHydratedRef.current) return;
    draftHydratedRef.current = true;

    const saved = readCreateCourseDraft(user.id);
    if (!saved) {
      setHydratingDraft(false);
      return;
    }

    setTitle(saved.title);
    setDescription(saved.description);
    setPrice(saved.price);
    setContent(saved.content);
    setDraftRestored(true);

    const hasUploadedVideos = saved.content.lessons.some((lesson) => lesson.video_asset_id);
    if (!hasUploadedVideos) {
      setHydratingDraft(false);
      return;
    }

    void refreshDraftVideoStatuses(saved.content)
      .then((refreshed) => setContent(refreshed))
      .finally(() => setHydratingDraft(false));
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id || hydratingDraft || draftDiscardedRef.current) return;

    const hasData =
      title.trim() ||
      description.trim() ||
      price.trim() ||
      content.lessons.some(
        (lesson) =>
          lesson.video_asset_id ||
          lesson.title.trim() ||
          lesson.upload_filename ||
          lesson.description?.trim()
      );

    if (!hasData) {
      clearCreateCourseDraft(user.id);
      return;
    }

    const timer = window.setTimeout(() => {
      writeCreateCourseDraft(user.id, {
        title,
        description,
        price,
        content,
        savedAt: Date.now(),
      });
    }, 400);

    return () => window.clearTimeout(timer);
  }, [user?.id, title, description, price, content, hydratingDraft]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!title.trim()) {
      setError('Course title is required');
      return;
    }

    const contentError = validateContentDraft(content);
    if (contentError) {
      setError(contentError);
      return;
    }

    setLoading(true);
    try {
      const parsedPrice = parsePriceForApi(price);

      const filledLessons = content.lessons
        .filter((l) => l.video_asset_id)
        .map((lesson, index) => ({
          title: lesson.title.trim() || undefined,
          video_asset_id: lesson.video_asset_id,
          video_status: lesson.video_status,
          video_duration_seconds: lesson.video_duration_seconds,
          video_max_height: lesson.video_max_height,
          description: lesson.description?.trim() || undefined,
          order_index: index,
        }));

      let course = await createCourseWithContent({
        title: title.trim(),
        description: description.trim() || undefined,
        price: parsedPrice,
        video_mode: content.video_mode,
        content: {
          video_mode: content.video_mode,
          lessons: filledLessons,
        },
      });

      if (thumbnailFile) {
        course = await uploadCourseThumbnail(course.id, thumbnailFile);
      }

      if (user?.id) {
        invalidateAdminCoursesCache(user.id);
        invalidateAdminAnalyticsCache(user.id);
      }
      invalidatePublicCoursesCache();

      if (user?.id) {
        clearCreateCourseDraft(user.id);
      }

      router.push(`/admin/courses/${course.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create course');
    } finally {
      setLoading(false);
    }
  };

  if (authLoading || hydratingDraft || !isAuthenticated || user?.role !== 'admin') {
    return (
      <div className="min-h-screen bg-background">
        <Header />
        <main className="container mx-auto max-w-2xl px-4 py-12">
          <Skeleton className="h-10 w-64" />
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container mx-auto max-w-2xl px-4 py-12">
        <Card className="space-y-6 p-6">
          <div>
            <h1 className="text-2xl font-bold">Create New Course</h1>
            <p className="text-muted-foreground">
              Add course details and upload a single video or playlist through Bunny Stream.
            </p>
          </div>

          {draftRestored && (
            <Alert>
              <AlertDescription>
                Your draft was restored from this browser. Videos still in Bunny Stream are
                re-linked automatically; missing uploads are cleared so you can upload again.
                Re-select a thumbnail if you had chosen one.
              </AlertDescription>
            </Alert>
          )}

          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="space-y-4">
              <h2 className="font-semibold">Course details</h2>
              <div className="space-y-2">
                <Label htmlFor="title">Course Title *</Label>
                <Input
                  id="title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="description">Description</Label>
                <Textarea
                  id="description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={3}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="price">Price (USD)</Label>
                <Input
                  id="price"
                  type="text"
                  inputMode="decimal"
                  placeholder="Leave empty for free"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Enter amount like 20.00, or leave blank for a free course.
                </p>
              </div>

              <CourseThumbnailUpload
                thumbnailUrl={null}
                pendingFile={thumbnailFile}
                onPendingFileChange={setThumbnailFile}
                disabled={loading}
              />
            </div>

            <CourseVideoEditor
              value={content}
              onChange={setContent}
              disabled={loading}
              uploading={loading}
            />

            <div className="flex gap-3">
              <Button type="button" variant="outline" onClick={handleCancel}>
                Cancel
              </Button>
              <Button type="submit" className="bg-blue-600 hover:bg-blue-700" disabled={loading}>
                {loading ? 'Creating...' : 'Create Course'}
              </Button>
            </div>
          </form>
        </Card>
      </main>
    </div>
  );
}
