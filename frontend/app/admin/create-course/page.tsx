'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { AdminShell } from '@/components/lms/admin-shell';
import { CourseCreationStepper } from '@/components/lms/create-course/course-creation-stepper';
import {
  StepDetails,
  StepDetailsHeader,
  type EnrollmentType,
} from '@/components/lms/create-course/step-details';
import { StepCurriculum } from '@/components/lms/create-course/step-curriculum';
import { StepReview } from '@/components/lms/create-course/step-review';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  curriculumToSyncPayload,
  emptyCurriculumDraft,
  validateCurriculumDraft,
  validateCurriculumExtrasSaved,
  mergeCurriculumFromCourse,
  type CourseCurriculumDraft,
  type CurriculumSaveError,
} from '@/lib/curriculum-draft';
import {
  createCourse,
  createCourseWithContent,
  syncCourseContent,
  publishCourse,
  updateCourse,
  uploadCourseThumbnail,
  uploadDraftThumbnail,
} from '@/lib/data-api';
import { normalizeThumbnailUrl } from '@/lib/thumbnail-url';
import { validateThumbnailFile } from '@/lib/thumbnail-validation';
import { invalidateAdminCoursesCache, invalidatePublicCoursesCache } from '@/lib/courses-supabase';
import { invalidateAdminAnalyticsCache } from '@/lib/admin-analytics-cache';
import { parsePriceForApi } from '@/lib/price';
import { normalizeCourseCategory } from '@/lib/course-categories';
import {
  clearCreateCourseDraft,
  dataUrlToFile,
  loadCreateCourseDraft,
  persistCreateCourseDraft,
  readFileAsDataUrl,
  refreshDraftVideoStatuses,
  type CreateCourseDraft,
} from '@/lib/create-course-draft';
import { Skeleton } from '@/components/ui/skeleton';

type WizardStep = 1 | 2 | 3;

export default function CreateCoursePage() {
  const router = useRouter();
  const { isAuthenticated, user, loading: authLoading } = useAuth();

  const [step, setStep] = useState<WizardStep>(1);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [level, setLevel] = useState('');
  const [enrollmentType, setEnrollmentType] = useState<EnrollmentType>('free');
  const [price, setPrice] = useState('');
  const [publishImmediately, setPublishImmediately] = useState(true);
  const [showOnWebsite, setShowOnWebsite] = useState(false);
  const [thumbnailFile, setThumbnailFile] = useState<File | null>(null);
  const [thumbnailUrl, setThumbnailUrl] = useState<string | null>(null);
  const [thumbnailDataUrl, setThumbnailDataUrl] = useState<string | null>(null);
  const [thumbnailFilename, setThumbnailFilename] = useState<string | null>(null);
  const [thumbnailMimeType, setThumbnailMimeType] = useState<string | null>(null);
  const [curriculum, setCurriculum] = useState<CourseCurriculumDraft>(emptyCurriculumDraft());
  const [error, setError] = useState('');
  const [curriculumSaveErrors, setCurriculumSaveErrors] = useState<CurriculumSaveError[]>(
    []
  );
  const [draftCourseId, setDraftCourseId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [draftRestored, setDraftRestored] = useState(false);
  const [hydratingDraft, setHydratingDraft] = useState(true);
  const draftHydratedRef = useRef(false);
  const draftDiscardedRef = useRef(false);

  const handleCancel = () => {
    draftDiscardedRef.current = true;
    if (user?.id) void clearCreateCourseDraft(user.id);
    router.push('/admin/courses');
  };

  const applySavedDraft = (saved: CreateCourseDraft) => {
    setTitle(saved.title);
    setDescription(saved.description);
    setPrice(saved.price);
    setCategory(saved.category ?? '');
    setLevel(saved.level ?? '');
    setEnrollmentType(saved.enrollmentType ?? 'free');
    setStep(saved.step ?? 1);
    setPublishImmediately(saved.publishImmediately ?? false);
    setShowOnWebsite(saved.showOnWebsite ?? false);
    setCurriculum(saved.curriculum);
    setDraftRestored(true);

    if (saved.thumbnailUrl) {
      setThumbnailUrl(normalizeThumbnailUrl(saved.thumbnailUrl) ?? saved.thumbnailUrl);
      setThumbnailDataUrl(null);
    } else if (saved.thumbnailDataUrl) {
      setThumbnailDataUrl(saved.thumbnailDataUrl);
      setThumbnailFilename(saved.thumbnailFilename ?? 'thumbnail.jpg');
      setThumbnailMimeType(saved.thumbnailMimeType ?? null);
      setThumbnailFile(
        dataUrlToFile(
          saved.thumbnailDataUrl,
          saved.thumbnailFilename ?? 'thumbnail.jpg',
          saved.thumbnailMimeType
        )
      );
    }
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

    void loadCreateCourseDraft(user.id)
      .then((saved) => {
        if (!saved) return;

        applySavedDraft(saved);

        const hasUploadedVideos = saved.curriculum.modules.some((m) =>
          m.lessons.some((lesson) => lesson.video_asset_id)
        );
        if (!hasUploadedVideos) return;

        return refreshDraftVideoStatuses(saved.curriculum).then((refreshed) =>
          setCurriculum(refreshed)
        );
      })
      .finally(() => setHydratingDraft(false));
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id || hydratingDraft || draftDiscardedRef.current) return;

    const hasData =
      title.trim() ||
      description.trim() ||
      category ||
      level ||
      price.trim() ||
      thumbnailUrl ||
      thumbnailDataUrl ||
      curriculum.modules.some((m) =>
        m.lessons.some(
          (lesson) =>
            lesson.video_asset_id ||
            lesson.title.trim() ||
            lesson.upload_filename ||
            lesson.description?.trim()
        )
      );

    if (!hasData) {
      void clearCreateCourseDraft(user.id);
      return;
    }

    const timer = window.setTimeout(() => {
      void persistCreateCourseDraft(user.id, {
        title,
        description,
        price,
        category,
        level,
        enrollmentType,
        step,
        publishImmediately,
        showOnWebsite,
        curriculum,
        thumbnailUrl,
        thumbnailDataUrl,
        thumbnailFilename,
        thumbnailMimeType,
        savedAt: Date.now(),
      });
    }, 400);

    return () => window.clearTimeout(timer);
  }, [
    user?.id,
    title,
    description,
    price,
    category,
    level,
    enrollmentType,
    step,
    publishImmediately,
    showOnWebsite,
    curriculum,
    thumbnailUrl,
    thumbnailDataUrl,
    thumbnailFilename,
    thumbnailMimeType,
    hydratingDraft,
  ]);

  const handleThumbnailChange = (file: File | null) => {
    if (!file) {
      setThumbnailFile(null);
      setThumbnailUrl(null);
      setThumbnailDataUrl(null);
      setThumbnailFilename(null);
      setThumbnailMimeType(null);
      return;
    }

    const thumbError = validateThumbnailFile(file);
    if (thumbError) {
      setError(thumbError);
      return;
    }

    setError('');
    setThumbnailFile(file);
    setThumbnailFilename(file.name);
    setThumbnailMimeType(file.type);
    void uploadDraftThumbnail(file)
      .then(({ thumbnail_url }) => {
        setThumbnailUrl(normalizeThumbnailUrl(thumbnail_url) ?? thumbnail_url);
        setThumbnailDataUrl(null);
      })
      .catch(() => {
        void readFileAsDataUrl(file).then((dataUrl) => {
          setThumbnailDataUrl(dataUrl);
          setThumbnailUrl(null);
        });
      });
  };

  const validateStep1 = () => {
    if (!title.trim()) {
      setError('Course title is required');
      return false;
    }
    if (enrollmentType === 'paid' && !parsePriceForApi(price)) {
      setError('Enter a valid tuition amount or choose Free Access');
      return false;
    }
    setError('');
    return true;
  };

  const validateStep2 = () => {
    const contentError = validateCurriculumDraft(curriculum);
    if (contentError) {
      setCurriculumSaveErrors([]);
      setError(contentError);
      return false;
    }
    const extras = validateCurriculumExtrasSaved(curriculum, {
      requireCourseIds: Boolean(draftCourseId),
    });
    if (!extras.ok) {
      setCurriculumSaveErrors(extras.errors);
      setError(extras.summary ?? 'Save all lesson extras before continuing.');
      return false;
    }
    setCurriculumSaveErrors([]);
    setError('');
    return true;
  };

  const ensureDraftCourse = async (): Promise<string | null> => {
    if (draftCourseId) return draftCourseId;
    const parsedPrice = parsePriceForApi(enrollmentType === 'paid' ? price : '');
    // Step 1: save course metadata only — videos/modules are added in step 2.
    const course = await createCourse({
      title: title.trim(),
      description: description.trim() || undefined,
      category: normalizeCourseCategory(category),
      level: level || undefined,
      price: parsedPrice,
      video_mode: 'module',
      thumbnail_url: thumbnailUrl ?? undefined,
    });
    setDraftCourseId(course.id);
    return course.id;
  };

  const handleEnrollmentTypeChange = (type: EnrollmentType) => {
    setEnrollmentType(type);
    if (type === 'free') setPrice('');
  };

  const submitCourse = async () => {
    if (!validateStep1() || !validateStep2()) return;

    setLoading(true);
    setError('');
    try {
      const parsedPrice = parsePriceForApi(enrollmentType === 'paid' ? price : '');

      const syncPayload = curriculumToSyncPayload(curriculum);

      let course = draftCourseId
        ? await syncCourseContent(draftCourseId, syncPayload)
        : await createCourseWithContent({
            title: title.trim(),
            description: description.trim() || undefined,
            category: normalizeCourseCategory(category),
            level: level || undefined,
            price: parsedPrice,
            video_mode: 'module',
            thumbnail_url: thumbnailUrl ?? undefined,
            content: syncPayload,
          });

      if (thumbnailFile) {
        const thumbError = validateThumbnailFile(thumbnailFile);
        if (thumbError) {
          setError(thumbError);
          return;
        }
        course = await uploadCourseThumbnail(course.id, thumbnailFile);
      } else if (thumbnailUrl && !course.thumbnail_url) {
        course = await updateCourse(course.id, { thumbnail_url: thumbnailUrl });
      }

      course = await updateCourse(course.id, { show_on_website: showOnWebsite });

      if (publishImmediately) {
        course = await publishCourse(course.id);
      }

      if (user?.id) {
        invalidateAdminCoursesCache(user.id);
        invalidateAdminAnalyticsCache(user.id);
      }
      invalidatePublicCoursesCache();
      await clearCreateCourseDraft(user?.id ?? '');

      router.push(publishImmediately ? '/courses' : `/admin/courses/${course.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create course');
    } finally {
      setLoading(false);
    }
  };

  if (authLoading || hydratingDraft || !isAuthenticated || user?.role !== 'admin') {
    return (
      <AdminShell pageTitle="Create Course" activeNav="/admin/create-course">
        <div className="max-w-4xl mx-auto relative">
          <div className="cinematic-glow" />
          <Skeleton className="h-10 w-64 mb-8" />
          <Skeleton className="h-96 w-full rounded-xl" />
        </div>
      </AdminShell>
    );
  }

  return (
    <AdminShell pageTitle="Create Course" activeNav="/admin/create-course">
      <div className="max-w-4xl mx-auto relative pb-stack-lg">
        <div className="cinematic-glow" />
        <StepDetailsHeader />
        <CourseCreationStepper current={step} variant="hero" />

        {draftRestored && step === 1 && (
          <Alert className="mb-stack-md border-outline-variant bg-surface-container">
            <AlertDescription className="text-on-surface-variant">
              Your draft was restored from the server, including videos, modules, and thumbnail.
            </AlertDescription>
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
            onEnrollmentTypeChange={handleEnrollmentTypeChange}
            onPriceChange={setPrice}
            onCancel={handleCancel}
            onNext={async () => {
              if (!validateStep1()) return;
              setLoading(true);
              setError('');
              try {
                await ensureDraftCourse();
                setStep(2);
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Failed to prepare course');
              } finally {
                setLoading(false);
              }
            }}
            error={error}
            loading={loading}
          />
        )}

        {step === 2 && (
          <StepCurriculum
            curriculum={curriculum}
            onCurriculumChange={(next) => {
              setCurriculum(next);
              setCurriculumSaveErrors([]);
            }}
            courseId={draftCourseId ?? undefined}
            courseTitle={title}
            thumbnailFile={thumbnailFile}
            thumbnailUrl={thumbnailUrl ?? thumbnailDataUrl}
            onThumbnailChange={handleThumbnailChange}
            disabled={loading}
            loading={loading}
            error={error}
            saveErrors={curriculumSaveErrors}
            onBack={() => {
              setError('');
              setCurriculumSaveErrors([]);
              setStep(1);
            }}
            onNext={async () => {
              if (!validateStep2()) return;
              if (!draftCourseId) {
                setError('Course draft is missing — go back to step 1 and try again.');
                return;
              }
              setLoading(true);
              setError('');
              try {
                const updated = await syncCourseContent(
                  draftCourseId,
                  curriculumToSyncPayload(curriculum)
                );
                setCurriculum((prev) => mergeCurriculumFromCourse(prev, updated));
                const extras = validateCurriculumExtrasSaved(
                  mergeCurriculumFromCourse(curriculum, updated),
                  { requireCourseIds: true }
                );
                if (!extras.ok) {
                  setCurriculumSaveErrors(extras.errors);
                  setError(extras.summary ?? 'Save all lesson extras before continuing.');
                  return;
                }
                setCurriculumSaveErrors([]);
                setStep(3);
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Failed to sync curriculum');
              } finally {
                setLoading(false);
              }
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
            thumbnailFile={thumbnailFile}
            thumbnailUrl={thumbnailUrl ?? thumbnailDataUrl}
            curriculum={curriculum}
            publishImmediately={publishImmediately}
            onPublishImmediatelyChange={(value) => {
              if (!loading) setPublishImmediately(value);
            }}
            showOnWebsite={showOnWebsite}
            onShowOnWebsiteChange={(value) => {
              if (!loading) setShowOnWebsite(value);
            }}
            error={error}
            loading={loading}
            onBack={() => {
              setError('');
              setStep(2);
            }}
            onSubmit={() => void submitCourse()}
            submitLabel={publishImmediately ? 'Publish Course' : 'Save as draft'}
          />
        )}
      </div>
    </AdminShell>
  );
}
