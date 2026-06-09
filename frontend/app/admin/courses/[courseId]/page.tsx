'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useParams } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { Header } from '@/components/header';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import {
  CourseVideoEditor,
  courseToContentDraft,
  validateContentDraft,
} from '@/components/course-video-editor';
import type { CourseContentDraft } from '@/components/course-video-editor';
import {
  getAdminCourse,
  updateCourse,
  syncCourseContent,
  publishCourse,
  unpublishCourse,
  deleteCourse,
  uploadCourseThumbnail,
} from '@/lib/data-api';
import { ApiError } from '@/lib/api-client';
import {
  subscribeToCourseDetail,
  invalidateAdminCoursesCache,
  invalidatePublicCoursesCache,
} from '@/lib/courses-supabase';
import { invalidateAdminAnalyticsCache } from '@/lib/admin-analytics-cache';
import { Course } from '@/lib/types';
import { CourseThumbnailUpload } from '@/components/course-thumbnail-upload';
import { formatPriceForInput, parsePriceForApi } from '@/lib/price';

interface PageProps {
  params: Promise<{ courseId: string }>;
}

export default function AdminCourseEditPage(_props: PageProps) {
  const { courseId } = useParams<{ courseId: string }>();
  const router = useRouter();
  const { isAuthenticated, user, loading: authLoading } = useAuth();
  const [course, setCourse] = useState<Course | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [pendingThumbnailFile, setPendingThumbnailFile] = useState<File | null>(null);
  const [content, setContent] = useState<CourseContentDraft | null>(null);

  const [savingDetails, setSavingDetails] = useState(false);
  const [uploadingThumbnail, setUploadingThumbnail] = useState(false);
  const [savingContent, setSavingContent] = useState(false);
  const [savingStatus, setSavingStatus] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const deletedRef = useRef(false);
  const uploadInProgressRef = useRef(false);

  const applyCourse = useCallback((data: Course, options?: { preserveContent?: boolean }) => {
    setCourse(data);
    setTitle(data.title);
    setDescription(data.description ?? '');
    setPrice(formatPriceForInput(data.price));
    setContent((prev) => {
      const serverDraft = courseToContentDraft(data);
      if (!options?.preserveContent || !prev) {
        return serverDraft;
      }

      const hasActiveUpload = prev.lessons.some((lesson) =>
        ['preparing', 'uploading', 'uploaded', 'processing'].includes(
          lesson.video_status ?? 'pending_upload'
        )
      );
      if (hasActiveUpload || uploadInProgressRef.current) {
        return prev;
      }

      return {
        ...serverDraft,
        lessons: serverDraft.lessons.map((serverLesson, index) => {
          const localLesson = prev.lessons[index];
          if (!localLesson?.video_asset_id) {
            return serverLesson;
          }
          return {
            ...serverLesson,
            ...localLesson,
            id: serverLesson.id ?? localLesson.id,
          };
        }),
      };
    });
    setPendingThumbnailFile(null);
  }, []);

  const loadCourse = useCallback(async () => {
    if (!courseId || deletedRef.current) return;
    try {
      const data = await getAdminCourse(courseId);
      applyCourse(data);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        deletedRef.current = true;
        router.replace('/admin/courses');
        return;
      }
      throw err;
    }
  }, [applyCourse, courseId, router]);

  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated || user?.role !== 'admin') {
      router.push('/auth/login');
      return;
    }

    if (!courseId) return;

    loadCourse()
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load course'))
      .finally(() => setLoading(false));
  }, [authLoading, isAuthenticated, user, loadCourse, router, courseId]);

  useEffect(() => {
    if (!user || user.role !== 'admin') return;

    const token = localStorage.getItem('token');
    if (!token) return;

    if (!token || !courseId) return;

    const channel = subscribeToCourseDetail(courseId, token, () => {
      if (deletedRef.current || uploadInProgressRef.current) return;
      loadCourse().catch(() => undefined);
    });

    return () => {
      channel?.unsubscribe();
    };
  }, [user, courseId, loadCourse]);

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!course) return;

    setSavingDetails(true);
    setError('');
    setSuccess('');
    try {
      let latest = course;
      const parsedPrice = parsePriceForApi(price);

      if (pendingThumbnailFile) {
        latest = await uploadCourseThumbnail(course.id, pendingThumbnailFile);
        setPendingThumbnailFile(null);
      }

      const updated = await updateCourse(course.id, {
        title: title.trim(),
        description: description.trim() || undefined,
        price: parsedPrice,
      });
      applyCourse({ ...latest, ...updated });
      setSuccess('Course details saved');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save course details');
    } finally {
      setSavingDetails(false);
    }
  };

  const handleSaveContent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!course || !content) return;

    const contentError = validateContentDraft(content);
    if (contentError) {
      setError(contentError);
      return;
    }

    setSavingContent(true);
    setError('');
    setSuccess('');
    try {
      const filledLessons = content.lessons
        .filter((l) => l.video_asset_id)
        .map((lesson, index) => ({
          id: lesson.id,
          title: lesson.title.trim() || undefined,
          video_asset_id: lesson.video_asset_id,
          video_status: lesson.video_status,
          video_duration_seconds: lesson.video_duration_seconds,
          video_max_height: lesson.video_max_height,
          description: lesson.description?.trim() || undefined,
          order_index: index,
        }));

      const updated = await syncCourseContent(course.id, {
        video_mode: content.video_mode,
        lessons: filledLessons,
      });
      applyCourse(updated);
      setSuccess(
        content.video_mode === 'playlist'
          ? 'Playlist saved — you can keep adding videos anytime'
          : 'Video saved'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save videos');
    } finally {
      setSavingContent(false);
    }
  };

  const handlePublish = async () => {
    if (!course) return;
    setSavingStatus(true);
    setError('');
    setSuccess('');
    try {
      await publishCourse(course.id);
      await loadCourse();
      setSuccess('Course published — visible in the catalog');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to publish course');
    } finally {
      setSavingStatus(false);
    }
  };

  const handleUnpublish = async () => {
    if (!course) return;
    setSavingStatus(true);
    setError('');
    setSuccess('');
    try {
      await unpublishCourse(course.id);
      await loadCourse();
      setSuccess('Course unpublished — hidden from catalog');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to unpublish course');
    } finally {
      setSavingStatus(false);
    }
  };

  const handleDelete = async () => {
    if (!course) return;

    setDeleting(true);
    setError('');
    try {
      await deleteCourse(course.id);
      deletedRef.current = true;
      invalidateAdminCoursesCache(course.instructor_id);
      invalidatePublicCoursesCache();
      invalidateAdminAnalyticsCache(course.instructor_id);
      setDeleteDialogOpen(false);
      router.replace('/admin/courses');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete course');
      setDeleting(false);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="min-h-screen bg-background">
        <Header />
        <main className="container mx-auto max-w-4xl px-4 py-12">
          <Skeleton className="h-10 w-64" />
        </main>
      </div>
    );
  }

  if (!course || !content) {
    return (
      <div className="min-h-screen bg-background">
        <Header />
        <main className="container mx-auto px-4 py-12">
          <Card className="space-y-4 p-6">
            <p>Course not found.</p>
            <Button asChild variant="outline">
              <Link href="/admin/courses">Back to Manage Courses</Link>
            </Button>
          </Card>
        </main>
      </div>
    );
  }

  const hasVideos = content.lessons.some((l) => l.title.trim() && l.video_asset_id);
  const hasProcessingVideos = content.lessons.some(
    (l) =>
      l.video_asset_id &&
      l.video_status &&
      !['ready', 'pending_upload'].includes(l.video_status)
  );

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container mx-auto max-w-4xl space-y-8 px-4 py-12">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-3xl font-bold">{course.title}</h1>
              <Badge variant={course.status === 'published' ? 'default' : 'secondary'}>
                {course.status}
              </Badge>
              <Badge variant="outline">{course.video_mode ?? content.video_mode}</Badge>
            </div>
            <p className="text-muted-foreground">
              Edit course details, switch between single video and playlist, publish, or delete.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <Link href="/admin/courses">Back</Link>
            </Button>
            {course.status !== 'published' ? (
              <Button
                className="bg-green-600 hover:bg-green-700"
                onClick={handlePublish}
                disabled={savingStatus || !hasVideos || hasProcessingVideos}
              >
                Publish
              </Button>
            ) : (
              <Button variant="secondary" onClick={handleUnpublish} disabled={savingStatus}>
                Unpublish
              </Button>
            )}
            <AlertDialog
              open={deleteDialogOpen}
              onOpenChange={(open) => {
                if (!deleting) setDeleteDialogOpen(open);
              }}
            >
              <AlertDialogTrigger asChild>
                <Button variant="destructive">Delete</Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete this course?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This will permanently delete <strong>{course.title}</strong> and all of its
                    videos. This action cannot be undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    className="bg-destructive text-white hover:bg-destructive/90"
                    disabled={deleting}
                    onClick={(event) => {
                      event.preventDefault();
                      void handleDelete();
                    }}
                  >
                    {deleting ? 'Deleting...' : 'Delete course'}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </div>

        {success && (
          <Alert>
            <AlertDescription>{success}</AlertDescription>
          </Alert>
        )}
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <Card className="space-y-4 p-6">
          <h2 className="text-xl font-semibold">Course details</h2>
          <form onSubmit={handleSaveDetails} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="title">Title *</Label>
              <Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} required />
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
            <div className="grid gap-4 sm:grid-cols-2">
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
            </div>

            <CourseThumbnailUpload
              thumbnailUrl={course.thumbnail_url}
              pendingFile={pendingThumbnailFile}
              onPendingFileChange={setPendingThumbnailFile}
              uploading={uploadingThumbnail}
              disabled={savingDetails}
            />

            <Button type="submit" disabled={savingDetails || uploadingThumbnail}>
              {savingDetails ? 'Saving...' : 'Save details'}
            </Button>
          </form>
        </Card>

        <form onSubmit={handleSaveContent} className="space-y-4">
          <CourseVideoEditor
            value={content}
            onChange={setContent}
            courseId={course.id}
            disabled={savingContent}
            uploading={savingContent}
            onUploadingChange={(active) => {
              uploadInProgressRef.current = active;
            }}
            onPersisted={() => {
              if (!courseId) return;
              getAdminCourse(courseId)
                .then((data) => applyCourse(data, { preserveContent: true }))
                .catch(() => undefined);
            }}
          />
          <Button
            type="submit"
            className="bg-blue-600 hover:bg-blue-700"
            disabled={savingContent}
          >
            {savingContent ? 'Saving videos...' : 'Save videos'}
          </Button>
        </form>

        <Card className="space-y-4 p-6">
          <h2 className="text-xl font-semibold">Saved videos</h2>
          {!course.sections?.some((s) => s.lessons?.length) ? (
            <p className="text-sm text-muted-foreground">No videos saved yet.</p>
          ) : (
            <ul className="space-y-1 text-sm text-muted-foreground">
              {course.sections
                .flatMap((section) => section.lessons ?? [])
                .map((lesson, index) => (
                  <li key={lesson.id}>
                    {index + 1}. {lesson.title}
                    {lesson.video_asset_id ? ' — uploaded' : ''}
                  </li>
                ))}
            </ul>
          )}
        </Card>
      </main>
    </div>
  );
}
