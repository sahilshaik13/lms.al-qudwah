'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useParams } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { AdminShell } from '@/components/lms/admin-shell';
import { Button } from '@/components/ui/button';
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
import { CourseCreationStepper } from '@/components/lms/create-course/course-creation-stepper';
import {
  StepDetails,
  StepDetailsHeader,
  type EnrollmentType,
} from '@/components/lms/create-course/step-details';
import { StepCurriculum } from '@/components/lms/create-course/step-curriculum';
import { StepReview } from '@/components/lms/create-course/step-review';
import {
  courseToCurriculumDraft,
  curriculumToSyncPayload,
  emptyCurriculumDraft,
  validateCurriculumDraft,
  validateCurriculumExtrasSaved,
  mergeCurriculumFromCourse,
  type CourseCurriculumDraft,
  type CurriculumSaveError,
} from '@/lib/curriculum-draft';
import {
  getAdminCourse,
  updateCourse,
  syncCourseContent,
  publishCourse,
  unpublishCourse,
  deleteCourse,
  getCourseDeleteImpact,
  uploadCourseThumbnail,
} from '@/lib/data-api';
import { ApiError } from '@/lib/api-client';
import {
  subscribeToCourseDetail,
  invalidateAdminCoursesCache,
  invalidatePublicCoursesCache,
} from '@/lib/courses-supabase';
import { invalidateAdminAnalyticsCache } from '@/lib/admin-analytics-cache';
import { Course, CourseDeleteImpact } from '@/lib/types';
import { formatPriceForInput, parsePriceForApi } from '@/lib/price';
import { normalizeCourseCategory } from '@/lib/course-categories';
import { validateThumbnailFile } from '@/lib/thumbnail-validation';
import { useSupabaseRealtimeToken } from '@/hooks/use-supabase-realtime-token';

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
  const [curriculumSaveErrors, setCurriculumSaveErrors] = useState<CurriculumSaveError[]>(
    []
  );
  const [success, setSuccess] = useState('');

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [pendingThumbnailFile, setPendingThumbnailFile] = useState<File | null>(null);
  const [curriculum, setCurriculum] = useState<CourseCurriculumDraft>(emptyCurriculumDraft());
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [category, setCategory] = useState('');
  const [level, setLevel] = useState('');
  const [enrollmentType, setEnrollmentType] = useState<EnrollmentType>('free');
  const [showOnWebsite, setShowOnWebsite] = useState(false);

  const [savingDetails, setSavingDetails] = useState(false);
  const [uploadingThumbnail, setUploadingThumbnail] = useState(false);
  const [savingContent, setSavingContent] = useState(false);
  const [savingStatus, setSavingStatus] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteImpact, setDeleteImpact] = useState<CourseDeleteImpact | null>(null);
  const [deleteImpactLoading, setDeleteImpactLoading] = useState(false);
  const [deletedSummary, setDeletedSummary] = useState<CourseDeleteImpact | null>(null);
  const deletedRef = useRef(false);
  const uploadInProgressRef = useRef(false);
  const realtimeToken = useSupabaseRealtimeToken();

  const applyCourse = useCallback((data: Course, options?: { preserveContent?: boolean }) => {
    setCourse(data);
    setTitle(data.title);
    setDescription(data.description ?? '');
    setPrice(formatPriceForInput(data.price));
    setCategory((data as { category?: string }).category ?? '');
    setLevel((data as { level?: string }).level ?? '');
    const priceInput = formatPriceForInput(data.price);
    const parsed = priceInput ? parsePriceForApi(priceInput) : null;
    setEnrollmentType(parsed != null && Number(parsed) > 0 ? 'paid' : 'free');
    setShowOnWebsite(Boolean(data.show_on_website));
    setCurriculum((prev) => {
      const serverDraft = courseToCurriculumDraft(data);
      if (!options?.preserveContent) {
        return serverDraft;
      }
      const hasActiveUpload = prev.modules.some((m) =>
        m.lessons.some((lesson) =>
          ['preparing', 'uploading', 'uploaded', 'processing'].includes(
            lesson.video_status ?? 'pending_upload'
          )
        )
      );
      if (hasActiveUpload || uploadInProgressRef.current) {
        return prev;
      }
      return serverDraft;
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
    if (!user || user.role !== 'admin' || !courseId || !realtimeToken) return;

    const channel = subscribeToCourseDetail(courseId, realtimeToken, () => {
      if (deletedRef.current || uploadInProgressRef.current) return;
      loadCourse().catch(() => undefined);
    });

    return () => {
      channel?.unsubscribe();
    };
  }, [user, courseId, loadCourse, realtimeToken]);

  const handleThumbnailFileChange = async (file: File | null) => {
    if (!file) {
      setPendingThumbnailFile(null);
      return;
    }

    const thumbError = validateThumbnailFile(file);
    if (thumbError) {
      setError(thumbError);
      setPendingThumbnailFile(null);
      return;
    }

    setPendingThumbnailFile(file);
    if (!course) return;

    setUploadingThumbnail(true);
    setError('');
    setSuccess('');
    try {
      const updated = await uploadCourseThumbnail(course.id, file);
      applyCourse(updated);
      invalidateAdminCoursesCache(course.instructor_id);
      invalidatePublicCoursesCache();
      setSuccess('Thumbnail uploaded');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload thumbnail');
      setPendingThumbnailFile(null);
    } finally {
      setUploadingThumbnail(false);
    }
  };

  const handleSaveCurriculum = async () => {
    if (!course) return;

    const contentError = validateCurriculumDraft(curriculum);
    if (contentError) {
      setCurriculumSaveErrors([]);
      setError(contentError);
      return false;
    }

    const extras = validateCurriculumExtrasSaved(curriculum, { requireCourseIds: true });
    if (!extras.ok) {
      setCurriculumSaveErrors(extras.errors);
      setError(extras.summary ?? 'Save all lesson extras before continuing.');
      return false;
    }

    setSavingContent(true);
    setError('');
    setSuccess('');
    setCurriculumSaveErrors([]);
    try {
      const updated = await syncCourseContent(course.id, curriculumToSyncPayload(curriculum));
      applyCourse(updated);
      setCurriculum(mergeCurriculumFromCourse(curriculum, updated));
      invalidateAdminCoursesCache(course.instructor_id);
      invalidatePublicCoursesCache();
      setSuccess('Modules and lessons saved');
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save curriculum');
      return false;
    } finally {
      setSavingContent(false);
    }
  };

  const handleSaveDetailsStep = async () => {
    if (!course || !title.trim()) {
      setError('Course title is required');
      return false;
    }
    setSavingDetails(true);
    setError('');
    try {
      const updated = await updateCourse(course.id, {
        title: title.trim(),
        description: description.trim() || undefined,
        price: parsePriceForApi(enrollmentType === 'paid' ? price : ''),
        category: normalizeCourseCategory(category),
        level: level || undefined,
        video_mode: 'module',
      });
      applyCourse(updated);
      invalidateAdminCoursesCache(course.instructor_id);
      invalidatePublicCoursesCache();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save details');
      return false;
    } finally {
      setSavingDetails(false);
    }
  };

  const handlePublish = async () => {
    if (!course) return;
    setSavingStatus(true);
    setError('');
    setSuccess('');
    try {
      await publishCourse(course.id);
      invalidateAdminCoursesCache(course.instructor_id);
      invalidatePublicCoursesCache();
      router.push('/courses');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to publish course');
    } finally {
      setSavingStatus(false);
    }
  };

  const handleToggleWebsiteVisibility = async () => {
    if (!course) return;
    const next = !showOnWebsite;
    setSavingStatus(true);
    setError('');
    setSuccess('');
    try {
      const updated = await updateCourse(course.id, { show_on_website: next });
      setShowOnWebsite(Boolean(updated.show_on_website));
      applyCourse(updated, { preserveContent: true });
      invalidateAdminCoursesCache(course.instructor_id);
      invalidatePublicCoursesCache();
      setSuccess(
        next
          ? 'Course is now visible on the marketing website.'
          : 'Course hidden from the marketing website.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update website visibility');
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

  const loadDeleteImpact = useCallback(async () => {
    if (!course) return;
    setDeleteImpactLoading(true);
    setDeleteImpact(null);
    setDeletedSummary(null);
    try {
      const impact = await getCourseDeleteImpact(course.id);
      setDeleteImpact(impact);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load delete summary');
      setDeleteDialogOpen(false);
    } finally {
      setDeleteImpactLoading(false);
    }
  }, [course]);

  const handleDelete = async () => {
    if (!course) return;

    setDeleting(true);
    setError('');
    setDeletedSummary(deleteImpact);
    try {
      const removed = await deleteCourse(course.id);
      setDeletedSummary(removed);
      deletedRef.current = true;
      invalidateAdminCoursesCache(course.instructor_id);
      invalidatePublicCoursesCache();
      invalidateAdminAnalyticsCache(course.instructor_id);
      setDeleteDialogOpen(false);
      router.replace('/admin/courses');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete course');
      setDeleting(false);
      setDeletedSummary(null);
    }
  };

  if (authLoading || loading) {
    return (
      <AdminShell pageTitle="Edit Course" activeNav="/admin/courses">
        <div className="max-w-4xl mx-auto">
          <Skeleton className="h-10 w-64" />
        </div>
      </AdminShell>
    );
  }

  if (!course) {
    return (
      <AdminShell pageTitle="Edit Course" activeNav="/admin/courses">
        <div className="max-w-4xl mx-auto bg-[#0F0F0F] border border-[#262626] rounded-xl p-padding-card space-y-4">
          <p className="text-on-surface">Course not found.</p>
          <Button asChild variant="outline">
            <Link href="/admin/courses">Back to Manage Courses</Link>
          </Button>
        </div>
      </AdminShell>
    );
  }

  const hasVideos = curriculum.modules.some((m) =>
    m.lessons.some((l) => l.video_asset_id)
  );
  const hasProcessingVideos = curriculum.modules.some((m) =>
    m.lessons.some(
      (l) =>
        l.video_asset_id &&
        l.video_status &&
        !['ready', 'pending_upload'].includes(l.video_status)
    )
  );

  return (
    <AdminShell pageTitle={`Edit: ${course.title}`} activeNav="/admin/courses">
      <div className="max-w-4xl mx-auto relative pb-stack-lg">
        <div className="cinematic-glow" />
        <StepDetailsHeader mode="edit" />
        <CourseCreationStepper current={step} variant="hero" />

        <div className="flex flex-wrap items-center gap-2 mb-4">
          <Badge variant={course.status === 'published' ? 'default' : 'secondary'}>
            {course.status}
          </Badge>
          {course.status !== 'published' ? (
            <Button
              size="sm"
              className="bg-green-600 hover:bg-green-700"
              onClick={() => void handlePublish()}
              disabled={savingStatus || !hasVideos || hasProcessingVideos}
              loading={savingStatus}
              loadingText="Publishing…"
            >
              Publish
            </Button>
          ) : (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void handleUnpublish()}
              disabled={savingStatus}
              loading={savingStatus}
              loadingText="Unpublishing…"
            >
              Unpublish
            </Button>
          )}
          <Button
            size="sm"
            variant={showOnWebsite ? 'default' : 'outline'}
            onClick={() => void handleToggleWebsiteVisibility()}
            disabled={savingStatus || course.status !== 'published'}
            title={
              course.status !== 'published'
                ? 'Publish the course before showing it on the website'
                : undefined
            }
          >
            {showOnWebsite ? 'On Website' : 'Show on Website'}
          </Button>
          <Button size="sm" variant="outline" asChild>
            <Link href={`/admin/courses/${courseId}/students`}>
              Students
            </Link>
          </Button>
          <Button size="sm" variant="outline" asChild>
            <Link href={`/admin/courses/${courseId}/announcements`}>
              Announcements
            </Link>
          </Button>
          <AlertDialog
            open={deleteDialogOpen}
            onOpenChange={(open) => {
              if (deleting) return;
              setDeleteDialogOpen(open);
              if (open) void loadDeleteImpact();
            }}
          >
            <AlertDialogTrigger asChild>
              <Button size="sm" variant="destructive">Delete</Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Permanently delete this course?</AlertDialogTitle>
                <AlertDialogDescription asChild>
                  <div className="space-y-3 text-sm text-muted-foreground">
                    <p>
                      <strong className="text-foreground">{course.title}</strong> and all related
                      data will be permanently removed. This cannot be undone.
                    </p>
                    {deleteImpactLoading ? (
                      <p>Loading what will be deleted…</p>
                    ) : deleteImpact ? (
                      <>
                        <div className="rounded-lg border border-destructive/25 bg-destructive/5 p-3 text-foreground">
                          <p className="mb-2 font-medium text-destructive">Will be deleted:</p>
                          <ul className="grid gap-1.5 text-sm">
                            <li>{deleteImpact.enrolled_students} enrolled student(s)</li>
                            <li>{deleteImpact.enrollments} enrollment record(s)</li>
                            <li>{deleteImpact.lessons} lesson(s) across {deleteImpact.modules} module(s)</li>
                            <li>{deleteImpact.reviews} review(s)</li>
                            <li>{deleteImpact.announcements} announcement(s)</li>
                            <li>{deleteImpact.certificates} certificate(s)</li>
                          </ul>
                        </div>
                        <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/5 p-3 text-foreground">
                          <p className="mb-2 font-medium text-emerald-600">Kept for accounting:</p>
                          <ul className="grid gap-1.5 text-sm">
                            <li>
                              {deleteImpact.payments_preserved} payment record(s) ·{' '}
                              {new Intl.NumberFormat('en-US', {
                                style: 'currency',
                                currency: 'USD',
                              }).format(deleteImpact.revenue_preserved)}{' '}
                              revenue
                            </li>
                          </ul>
                          <p className="mt-2 text-xs text-muted-foreground">
                            Payment history stays in your analytics. Stripe charges are not refunded.
                          </p>
                        </div>
                      </>
                    ) : null}
                    {deleting && deletedSummary ? (
                      <div className="rounded-lg border border-border/60 bg-muted/30 p-3 text-foreground">
                        <p className="font-medium">Removing…</p>
                        <ul className="mt-2 grid gap-1 text-sm">
                          <li>Course content and enrollments</li>
                          <li>
                            Preserving {deletedSummary.payments_preserved} payment record(s) for
                            accounting
                          </li>
                        </ul>
                      </div>
                    ) : null}
                  </div>
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  className="bg-destructive text-white hover:bg-destructive/90"
                  disabled={deleting || deleteImpactLoading || !deleteImpact}
                  onClick={(event) => {
                    event.preventDefault();
                    void handleDelete();
                  }}
                >
                  {deleting ? 'Deleting…' : 'Delete everything'}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>

        {success && (
          <Alert className="mb-4">
            <AlertDescription>{success}</AlertDescription>
          </Alert>
        )}

        {step === 1 && (
          <StepDetails
            title={title}
            description={description}
            category={category}
            level={level}
            enrollmentType={enrollmentType}
            price={price}
            onTitleChange={setTitle}
            onDescriptionChange={setDescription}
            onCategoryChange={setCategory}
            onLevelChange={setLevel}
            onEnrollmentTypeChange={(t) => {
              setEnrollmentType(t);
              if (t === 'free') setPrice('');
            }}
            onPriceChange={setPrice}
            onCancel={() => router.push('/admin/courses')}
            onNext={async () => {
              const ok = await handleSaveDetailsStep();
              if (ok) {
                setError('');
                setStep(2);
              }
            }}
            error={error}
            loading={savingDetails}
          />
        )}

        {step === 2 && (
          <StepCurriculum
            curriculum={curriculum}
            onCurriculumChange={(next) => {
              setCurriculum(next);
              setCurriculumSaveErrors([]);
            }}
            courseId={course.id}
            courseTitle={course.title}
            thumbnailFile={pendingThumbnailFile}
            thumbnailUrl={course.thumbnail_url}
            onThumbnailChange={handleThumbnailFileChange}
            disabled={savingContent || uploadingThumbnail}
            loading={savingContent}
            error={error}
            saveErrors={curriculumSaveErrors}
            onBack={() => {
              setError('');
              setCurriculumSaveErrors([]);
              setStep(1);
            }}
            onNext={async () => {
              const ok = await handleSaveCurriculum();
              if (ok) setStep(3);
            }}
          />
        )}

        {step === 3 && (
          <StepReview
            title={title}
            description={description}
            category={category}
            level={level}
            price={price}
            enrollmentType={enrollmentType}
            thumbnailFile={pendingThumbnailFile}
            thumbnailUrl={course.thumbnail_url}
            curriculum={curriculum}
            publishImmediately={course.status === 'published'}
            onPublishImmediatelyChange={() => undefined}
            showOnWebsite={showOnWebsite}
            onShowOnWebsiteChange={(value) => {
              if (!savingStatus) setShowOnWebsite(value);
            }}
            error={error}
            loading={savingStatus}
            onBack={() => {
              setError('');
              setStep(2);
            }}
            onSubmit={async () => {
              setSavingStatus(true);
              setError('');
              try {
                await updateCourse(course.id, { show_on_website: showOnWebsite });
                invalidateAdminCoursesCache(course.instructor_id);
                invalidatePublicCoursesCache();
                router.push('/admin/courses');
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Failed to save visibility');
              } finally {
                setSavingStatus(false);
              }
            }}
            submitLabel="Save & finish"
          />
        )}
      </div>
    </AdminShell>
  );
}
