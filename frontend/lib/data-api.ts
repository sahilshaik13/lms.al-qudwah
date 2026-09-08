// FastAPI data layer - replaces Supabase direct calls
import { apiFetch, UserResponse } from "./api-client";
import { resolveCourseThumbnailUrl } from "./thumbnail-url";
import { getApiBaseUrl } from "./backend-health";
import { ApiError } from "./auth-session";
import {
  Course,
  CourseDeleteImpact,
  Enrollment,
  Progress,
  LessonAnalytics,
  AnalyticsPeriod,
  TimeseriesResponse,
  VideoAnalyticsSummary,
  LessonVideoStatus,
  StudentQuiz,
  QuizSubmitResult,
  QuizQuestion,
  LessonResource,
  LessonChapter,
  Certificate,
  LessonSearchResult,
  LearningStreak,
  StudentLessonNote,
  CourseRatingSummary,
  CourseReview,
  CourseStudentItem,
  CourseAnnouncement,
  Coupon,
  CouponValidation,
  AvailableCouponOffer,
  CheckoutIntentResponse,
  CheckoutCompleteResponse,
} from "./types";

/** Authenticated admin calls — redirect to login on 401, no global error toast. */
const protectedFetch = {
  skipAuthRedirect: false,
  suppressGlobalError: true,
} as const;

// Course endpoints
function withCourseThumbnail<T extends { title: string; thumbnail_url?: string | null }>(course: T): T {
  return {
    ...course,
    thumbnail_url: resolveCourseThumbnailUrl(course.title, course.thumbnail_url) ?? "",
  };
}

export async function getCourses(): Promise<Course[]> {
  const courses = await apiFetch<Course[]>("/courses/public");
  return courses.map(withCourseThumbnail);
}

export async function searchCourses(query: string): Promise<Course[]> {
  const q = query.trim();
  if (!q) return getCourses();
  const courses = await apiFetch<Course[]>(`/courses/public/search?q=${encodeURIComponent(q)}`);
  return courses.map(withCourseThumbnail);
}

export async function getCourse(id: string): Promise<Course | null> {
  try {
    const course = await apiFetch<Course>(`/courses/public/${id}`);
    return withCourseThumbnail(course);
  } catch (error) {
    return null;
  }
}

export async function getEnrolledCourse(courseId: string): Promise<Course> {
  const course = await apiFetch<Course>(`/student/courses/${courseId}`);
  return withCourseThumbnail(course);
}

export async function searchCourseLessons(
  courseId: string,
  query: string
): Promise<LessonSearchResult[]> {
  const q = query.trim();
  if (!q) return [];
  return apiFetch<LessonSearchResult[]>(
    `/student/courses/${courseId}/search?q=${encodeURIComponent(q)}`,
    protectedFetch
  );
}

export async function getLessonEmbedUrl(
  courseId: string,
  lessonId: string
): Promise<string> {
  const data = await apiFetch<{ player_url: string }>(
    `/student/courses/${courseId}/lessons/${lessonId}/embed`
  );
  return data.player_url;
}

export async function getAdminCourse(courseId: string): Promise<Course> {
  return apiFetch<Course>(`/courses/admin/${courseId}`);
}

// Enrollment endpoints
export interface LearningHeatmapDay {
  date: string;
  logged_in: boolean;
  completion_pct: number;
  level: number;
}

export interface LearningHeatmapResponse {
  start_date: string | null;
  end_date: string;
  overall_completion_pct: number;
  days: LearningHeatmapDay[];
}

export async function getLearningHeatmap(): Promise<LearningHeatmapResponse> {
  return apiFetch<LearningHeatmapResponse>('/student/learning-heatmap', protectedFetch);
}

export async function getLearningStreak(): Promise<LearningStreak> {
  return apiFetch<LearningStreak>('/student/streak', protectedFetch);
}

export async function getStudentEnrollments(): Promise<Enrollment[]> {
  const enrollments = await apiFetch<(Enrollment & { course?: Enrollment["courses"] })[]>(
    "/student/my-enrollments"
  );
  // Backend returns `course` (singular); the UI expects `courses`.
  return enrollments.map((e) => {
    const raw = e.courses ?? e.course;
    const courses = raw
      ? {
          ...raw,
          description: raw.description ?? "",
          thumbnail_url: resolveCourseThumbnailUrl(raw.title, raw.thumbnail_url) ?? "",
        }
      : undefined;
    return { ...e, courses };
  });
}

export async function createEnrollment(
  courseId: string,
  couponCode?: string | null
): Promise<void> {
  await apiFetch<void>("/student/enroll", {
    method: "POST",
    body: JSON.stringify({
      course_id: courseId,
      coupon_code: couponCode?.trim() || null,
    }),
    ...protectedFetch,
  });
}

export async function createCheckoutIntent(
  courseId: string,
  couponCode?: string | null
): Promise<CheckoutIntentResponse> {
  return apiFetch<CheckoutIntentResponse>("/student/checkout/intent", {
    method: "POST",
    body: JSON.stringify({
      course_id: courseId,
      coupon_code: couponCode?.trim() || null,
    }),
    ...protectedFetch,
  });
}

export async function completeCheckout(
  paymentIntentId: string
): Promise<CheckoutCompleteResponse> {
  return apiFetch<CheckoutCompleteResponse>("/student/checkout/complete", {
    method: "POST",
    body: JSON.stringify({ payment_intent_id: paymentIntentId }),
    ...protectedFetch,
  });
}

export async function validateCoupon(
  courseId: string,
  code: string
): Promise<CouponValidation> {
  return apiFetch<CouponValidation>("/student/coupons/validate", {
    method: "POST",
    body: JSON.stringify({ course_id: courseId, code }),
    ...protectedFetch,
  });
}

export async function getAvailableCoupons(
  courseId: string,
  options?: { authenticated?: boolean }
): Promise<AvailableCouponOffer[]> {
  const paths = options?.authenticated
    ? [
        `/student/courses/${courseId}/available-coupons`,
        `/courses/public/${courseId}/available-coupons`,
      ]
    : [`/courses/public/${courseId}/available-coupons`];

  for (const path of paths) {
    try {
      const data = await apiFetch<{ items: AvailableCouponOffer[] }>(path, {
        suppressGlobalError: true,
        skipAuthRedirect: !path.startsWith("/student"),
      });
      return data.items ?? [];
    } catch (err) {
      const status = err instanceof ApiError ? err.status : undefined;
      if (status === 404) {
        return [];
      }
      if (process.env.NODE_ENV === "development") {
        console.warn("[coupons] endpoint unavailable, using course payload if present", err);
      }
    }
  }
  return [];
}

export async function getCourseAnnouncements(
  courseId: string
): Promise<CourseAnnouncement[]> {
  return apiFetch<CourseAnnouncement[]>(
    `/student/courses/${courseId}/announcements`,
    protectedFetch
  );
}

export async function getAdminCourseAnnouncements(
  courseId: string
): Promise<CourseAnnouncement[]> {
  return apiFetch<CourseAnnouncement[]>(
    `/courses/admin/${courseId}/announcements`,
    protectedFetch
  );
}

export async function createCourseAnnouncement(
  courseId: string,
  payload: { title: string; body: string }
): Promise<CourseAnnouncement> {
  return apiFetch<CourseAnnouncement>(`/courses/admin/${courseId}/announcements`, {
    method: "POST",
    body: JSON.stringify(payload),
    ...protectedFetch,
  });
}

export async function getAdminCoupons(): Promise<{ items: Coupon[]; total: number }> {
  return apiFetch<{ items: Coupon[]; total: number }>("/admin/coupons", protectedFetch);
}

export async function createAdminCoupon(payload: {
  code: string;
  discount_type: 'percent' | 'fixed';
  discount_val: number;
  max_uses?: number | null;
  expires_at?: string | null;
  course_id?: string | null;
  is_active?: boolean;
  first_enrollment_only?: boolean;
}): Promise<Coupon> {
  return apiFetch<Coupon>("/admin/coupons", {
    method: "POST",
    body: JSON.stringify(payload),
    ...protectedFetch,
  });
}

export async function updateAdminCoupon(
  couponId: string,
  payload: Partial<{
    discount_type: 'percent' | 'fixed';
    discount_val: number;
    max_uses: number | null;
    expires_at: string | null;
    course_id: string | null;
    is_active: boolean;
    first_enrollment_only: boolean;
  }>
): Promise<Coupon> {
  return apiFetch<Coupon>(`/admin/coupons/${couponId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
    ...protectedFetch,
  });
}

export async function deleteAdminCoupon(couponId: string): Promise<void> {
  await apiFetch<void>(`/admin/coupons/${couponId}`, {
    method: "DELETE",
    ...protectedFetch,
  });
}

export async function exportCourseNotesPdf(courseId: string): Promise<void> {
  const url = `${getApiBaseUrl()}/student/courses/${courseId}/student-notes/export`;
  const res = await fetch(url, { credentials: "include" });
  if (!res.ok) {
    let message = "Could not export notes";
    try {
      const data = await res.json();
      message = data.detail || message;
    } catch {
      // ignore
    }
    throw new ApiError(message, res.status);
  }
  const blob = await res.blob();
  const disposition = res.headers.get("Content-Disposition") ?? "";
  const match = disposition.match(/filename="?([^"]+)"?/);
  const filename = match?.[1] ?? "course-notes.pdf";
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(objectUrl);
}

export async function getEnrollmentProgress(enrollmentId: string): Promise<Progress[]> {
  const progress = await apiFetch<Progress[]>(`/student/${enrollmentId}/progress`);
  return progress;
}

export async function markLessonComplete(
  enrollmentId: string,
  lessonId: string
): Promise<void> {
  await apiFetch<void>(`/student/${enrollmentId}/progress/${lessonId}/complete`, {
    method: "POST",
  });
}

// Admin endpoints
export interface AdminAnalytics {
  total_courses: number;
  total_students: number;
  total_revenue: number;
}

export async function getAdminAnalytics(): Promise<AdminAnalytics> {
  return apiFetch<AdminAnalytics>("/admin/analytics", protectedFetch);
}

export interface CourseContentPayload {
  video_mode: "single" | "playlist" | "module";
  section_title?: string;
  sections?: Array<{
    id?: string;
    title: string;
    order_index?: number;
    lessons: Array<{
      id?: string;
      title?: string;
      video_asset_id?: string;
      video_status?: LessonVideoStatus;
      video_duration_seconds?: number;
      video_max_height?: number;
      description?: string;
      order_index?: number;
    }>;
  }>;
  lessons?: Array<{
    id?: string;
    title?: string;
    video_asset_id?: string;
    video_status?: LessonVideoStatus;
    video_duration_seconds?: number;
    video_max_height?: number;
    description?: string;
    order_index?: number;
  }>;
}

export interface StreamUploadSession {
  asset_id: string;
  upload_url: string;
  library_id: string;
  expiration_time: number;
  signature: string;
}

export interface StreamAssetStatus {
  asset_id: string;
  status: LessonVideoStatus;
  duration_seconds: number | null;
  max_height: number | null;
  playback_hls_url: string;
  thumbnail_url?: string | null;
  encode_progress?: number | null;
}

// Course management (admin only)
export async function createCourse(courseData: {
  title: string;
  description?: string;
  category?: string;
  level?: string;
  price?: number | string | null;
  is_subscription?: boolean;
  thumbnail_url?: string;
  video_mode?: "single" | "playlist" | "module";
  show_on_website?: boolean;
}): Promise<Course> {
  const course = await apiFetch<Course>("/courses/admin", {
    method: "POST",
    body: JSON.stringify(courseData),
  });
  return course;
}

export async function createCourseWithContent(payload: {
  title: string;
  description?: string;
  category?: string;
  level?: string;
  price?: number | string | null;
  is_subscription?: boolean;
  thumbnail_url?: string;
  video_mode?: "single" | "playlist" | "module";
  show_on_website?: boolean;
  content: CourseContentPayload;
}): Promise<Course> {
  return apiFetch<Course>("/courses/admin/with-content", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateCourse(
  courseId: string,
  courseData: {
    title?: string;
    description?: string;
    price?: number | string | null;
    category?: string;
    level?: string;
    is_subscription?: boolean;
    thumbnail_url?: string;
    video_mode?: "single" | "playlist" | "module";
    status?: "draft" | "published";
    show_on_website?: boolean;
  }
): Promise<Course> {
  return apiFetch<Course>(`/courses/admin/${courseId}`, {
    method: "PATCH",
    body: JSON.stringify(courseData),
  });
}

export async function uploadCourseThumbnail(courseId: string, file: File): Promise<Course> {
  const formData = new FormData();
  formData.append("file", file, file.name);

  return apiFetch<Course>(`/courses/admin/${courseId}/thumbnail`, {
    method: "POST",
    body: formData,
    ...protectedFetch,
  });
}

export async function createStreamUploadSession(
  filename: string,
  maxDurationSeconds: number = 21600,
  title?: string
): Promise<StreamUploadSession> {
  return apiFetch<StreamUploadSession>("/courses/admin/videos/upload-session", {
    method: "POST",
    body: JSON.stringify({
      filename,
      title: title?.trim() || undefined,
      max_duration_seconds: maxDurationSeconds,
    }),
  });
}

export async function uploadVideoTus(
  session: StreamUploadSession,
  file: File,
  onProgress?: (percent: number) => void,
  title?: string
): Promise<void> {
  const tus = await import("tus-js-client");

  await new Promise<void>((resolve, reject) => {
    const upload = new tus.Upload(file, {
      endpoint: session.upload_url,
      retryDelays: [0, 3000, 5000, 10000, 20000, 60000],
      headers: {
        AuthorizationSignature: session.signature,
        AuthorizationExpire: String(session.expiration_time),
        VideoId: session.asset_id,
        LibraryId: session.library_id,
      },
      metadata: {
        filetype: file.type || "video/mp4",
        title: title?.trim() || file.name,
      },
      onError: (error) => reject(error),
      onProgress: (bytesUploaded, bytesTotal) => {
        if (!bytesTotal) return;
        onProgress?.(Math.round((bytesUploaded / bytesTotal) * 100));
      },
      onSuccess: () => resolve(),
    });

    // Start immediately — do not block on fingerprint lookup (was causing long stalls).
    upload.start();
    void upload.findPreviousUploads().catch(() => undefined);
  });
}

/** Returns null when the asset no longer exists (stale draft / deleted video). */
export async function getStreamAssetStatus(assetId: string): Promise<StreamAssetStatus | null> {
  try {
    return await apiFetch<StreamAssetStatus>(
      `/courses/admin/videos/${encodeURIComponent(assetId)}/status`,
      { suppressGlobalError: true }
    );
  } catch (err) {
    if (err instanceof ApiError && err.status && [404, 502, 503].includes(err.status)) {
      return null;
    }
    throw err;
  }
}

export async function attachLessonVideo(
  courseId: string,
  lessonId: string,
  assetId: string
): Promise<void> {
  await apiFetch(`/courses/admin/${courseId}/lessons/${lessonId}/attach-video`, {
    method: "POST",
    body: JSON.stringify({ asset_id: assetId }),
  });
}

export async function patchLesson(
  lessonId: string,
  payload: { title?: string }
): Promise<void> {
  await apiFetch(`/courses/admin/lessons/${lessonId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
    suppressGlobalError: true,
  });
}

export async function syncCourseContent(
  courseId: string,
  content: CourseContentPayload
): Promise<Course> {
  return apiFetch<Course>(`/courses/admin/${courseId}/content`, {
    method: "PUT",
    body: JSON.stringify(content),
  });
}

export async function reorderCourseContent(
  courseId: string,
  payload: {
    sections: { id: string; order_index: number }[];
    lessons: { id: string; order_index: number }[];
  }
): Promise<Course> {
  return apiFetch<Course>(`/courses/admin/${courseId}/content/reorder`, {
    method: "PATCH",
    body: JSON.stringify(payload),
    ...protectedFetch,
  });
}

export interface CourseStudentListResponse {
  items: CourseStudentItem[];
  total: number;
}

export async function getCourseStudents(
  courseId: string
): Promise<CourseStudentListResponse> {
  return apiFetch<CourseStudentListResponse>(
    `/courses/admin/${courseId}/students`,
    protectedFetch
  );
}

export async function unenrollCourseStudent(
  courseId: string,
  studentId: string
): Promise<void> {
  await apiFetch<void>(`/courses/admin/${courseId}/students/${studentId}/unenroll`, {
    method: "POST",
    ...protectedFetch,
  });
}

export async function resetCourseStudentProgress(
  courseId: string,
  studentId: string
): Promise<void> {
  await apiFetch<void>(
    `/courses/admin/${courseId}/students/${studentId}/reset-progress`,
    { method: "POST", ...protectedFetch }
  );
}

export async function getStudentLessonNotes(
  courseId: string,
  lessonId: string
): Promise<StudentLessonNote[]> {
  return apiFetch<StudentLessonNote[]>(
    `/student/courses/${courseId}/lessons/${lessonId}/student-notes`,
    protectedFetch
  );
}

export async function createStudentLessonNote(
  courseId: string,
  lessonId: string,
  payload: { content: string; timestamp_sec?: number | null }
): Promise<StudentLessonNote> {
  return apiFetch<StudentLessonNote>(
    `/student/courses/${courseId}/lessons/${lessonId}/student-notes`,
    {
      method: "POST",
      body: JSON.stringify(payload),
      ...protectedFetch,
    }
  );
}

export async function updateStudentLessonNote(
  noteId: string,
  payload: { content: string; timestamp_sec?: number | null }
): Promise<StudentLessonNote> {
  return apiFetch<StudentLessonNote>(`/student/student-notes/${noteId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
    ...protectedFetch,
  });
}

export async function deleteStudentLessonNote(noteId: string): Promise<void> {
  await apiFetch<void>(`/student/student-notes/${noteId}`, {
    method: "DELETE",
    ...protectedFetch,
  });
}

export async function getCourseReviews(courseId: string): Promise<CourseRatingSummary> {
  return apiFetch<CourseRatingSummary>(`/courses/public/${courseId}/reviews`);
}

export async function submitCourseReview(
  courseId: string,
  payload: { rating: number; review_text?: string | null }
): Promise<CourseReview> {
  return apiFetch<CourseReview>(`/student/courses/${courseId}/review`, {
    method: "POST",
    body: JSON.stringify(payload),
    ...protectedFetch,
  });
}

export async function getCourseDeleteImpact(courseId: string): Promise<CourseDeleteImpact> {
  return apiFetch<CourseDeleteImpact>(`/courses/admin/${courseId}/delete-impact`, protectedFetch);
}

export async function deleteCourse(courseId: string): Promise<CourseDeleteImpact> {
  return apiFetch<CourseDeleteImpact>(`/courses/admin/${courseId}`, {
    method: "DELETE",
    ...protectedFetch,
  });
}

export async function getLessonAnalytics(
  courseId: string,
  lessonId: string
): Promise<LessonAnalytics> {
  return apiFetch<LessonAnalytics>(
    `/courses/admin/${courseId}/lessons/${lessonId}/analytics`,
    protectedFetch
  );
}

export async function unpublishCourse(courseId: string): Promise<Course> {
  return apiFetch<Course>(`/courses/admin/${courseId}/unpublish`, {
    method: "PATCH",
  });
}

export async function createSection(sectionData: {
  course_id: string;
  title: string;
  order_index: number;
}): Promise<unknown> {
  const section = await apiFetch<unknown>("/courses/admin/sections", {
    method: "POST",
    body: JSON.stringify(sectionData),
  });
  return section;
}

export async function createLesson(lessonData: {
  section_id: string;
  title: string;
  description?: string;
  video_asset_id?: string;
  video_status?: LessonVideoStatus;
  video_duration_seconds?: number;
  video_max_height?: number;
  order_index: number;
  duration_minutes?: number;
}): Promise<unknown> {
  const lesson = await apiFetch<unknown>("/courses/admin/lessons", {
    method: "POST",
    body: JSON.stringify(lessonData),
  });
  return lesson;
}

export async function publishCourse(courseId: string): Promise<Course> {
  const course = await apiFetch<Course>(`/courses/admin/${courseId}/publish`, {
    method: "PATCH",
  });
  return course;
}

export async function getInstructorCourses(): Promise<Course[]> {
  const courses = await apiFetch<Course[]>("/courses/admin", protectedFetch);
  return courses;
}

export async function getOverallTimeseries(
  period: AnalyticsPeriod = "monthly"
): Promise<TimeseriesResponse> {
  return apiFetch<TimeseriesResponse>(`/admin/analytics/timeseries?period=${period}`, protectedFetch);
}

export async function getCourseTimeseries(
  courseId: string,
  period: AnalyticsPeriod = "monthly"
): Promise<TimeseriesResponse> {
  return apiFetch<TimeseriesResponse>(
    `/admin/analytics/courses/${courseId}/timeseries?period=${period}`,
    protectedFetch
  );
}

export async function getLessonTimeseries(
  courseId: string,
  lessonId: string,
  period: AnalyticsPeriod = "monthly"
): Promise<TimeseriesResponse> {
  return apiFetch<TimeseriesResponse>(
    `/admin/analytics/courses/${courseId}/lessons/${lessonId}/timeseries?period=${period}`,
    protectedFetch
  );
}

export async function getVideoAnalyticsList(): Promise<{ videos: VideoAnalyticsSummary[] }> {
  return apiFetch<{ videos: VideoAnalyticsSummary[] }>(
    "/admin/analytics/videos",
    protectedFetch
  );
}

// ---- P1: Quizzes ----
export async function getStudentSectionQuiz(
  courseId: string,
  sectionId: string
): Promise<StudentQuiz | null> {
  return apiFetch<StudentQuiz | null>(
    `/student/courses/${courseId}/sections/${sectionId}/quiz`
  );
}

/** Student quiz API, or admin preview (instructor is not enrolled as a student). */
export async function getSectionQuiz(
  courseId: string,
  sectionId: string,
  asAdmin = false
): Promise<StudentQuiz | null> {
  if (!asAdmin) {
    return getStudentSectionQuiz(courseId, sectionId);
  }

  const admin = await getAdminSectionQuiz(courseId, sectionId);
  if (!admin) return null;

  return {
    id: admin.id,
    section_id: admin.section_id,
    title: admin.title,
    pass_score: admin.pass_score,
    attempts_allowed: admin.attempts_allowed,
    attempts_used: 0,
    best_score: null,
    passed: false,
    show_answers: admin.show_answers,
    trigger_at_seconds: admin.trigger_at_seconds,
    trigger_lesson_id: admin.trigger_lesson_id,
    questions: admin.questions.map((q) => ({
      id: q.id,
      question: q.question,
      type: q.type,
      options: q.options?.map(({ id, text }) => ({ id, text })),
      points: q.points,
      position: q.position,
      lesson_id: q.lesson_id ?? null,
    })),
    locked_lessons: [],
    all_questions_unlocked: true,
  };
}

export async function submitSectionQuiz(
  courseId: string,
  sectionId: string,
  answers: Record<string, string>
): Promise<QuizSubmitResult> {
  return apiFetch<QuizSubmitResult>(
    `/student/courses/${courseId}/sections/${sectionId}/quiz/submit`,
    { method: "POST", body: JSON.stringify({ answers }) }
  );
}

export interface AdminQuiz {
  id: string;
  section_id: string;
  title: string;
  pass_score: number;
  attempts_allowed: number;
  show_answers?: boolean;
  trigger_at_seconds?: number | null;
  trigger_lesson_id?: string | null;
  questions: Array<QuizQuestion & { lesson_id?: string | null }>;
}

export async function getAdminSectionQuiz(
  courseId: string,
  sectionId: string
): Promise<AdminQuiz | null> {
  return apiFetch<AdminQuiz | null>(
    `/courses/admin/${courseId}/sections/${sectionId}/quiz`,
    protectedFetch
  );
}

export async function saveAdminSectionQuiz(
  courseId: string,
  sectionId: string,
  payload: {
    title: string;
    pass_score: number;
    attempts_allowed: number;
    show_answers?: boolean;
    trigger_at_seconds?: number | null;
    trigger_lesson_id?: string | null;
    questions: QuizQuestion[];
  }
): Promise<AdminQuiz> {
  return apiFetch<AdminQuiz>(
    `/courses/admin/${courseId}/sections/${sectionId}/quiz`,
    { method: "PUT", body: JSON.stringify(payload), ...protectedFetch }
  );
}

export async function deleteAdminSectionQuiz(
  courseId: string,
  sectionId: string
): Promise<void> {
  await apiFetch<void>(
    `/courses/admin/${courseId}/sections/${sectionId}/quiz`,
    { method: "DELETE", ...protectedFetch }
  );
}

// ---- P1: Lesson resources & chapters ----
export async function getLessonResources(
  courseId: string,
  lessonId: string,
  asAdmin = false
): Promise<LessonResource[]> {
  const path = asAdmin
    ? `/courses/admin/${courseId}/lessons/${lessonId}/resources`
    : `/student/courses/${courseId}/lessons/${lessonId}/resources`;
  return apiFetch<LessonResource[]>(path, asAdmin ? protectedFetch : undefined);
}

export async function uploadLessonResource(
  courseId: string,
  lessonId: string,
  title: string,
  file: File,
  fileType?: string
): Promise<LessonResource> {
  const form = new FormData();
  form.append("title", title);
  form.append("file", file);
  if (fileType) form.append("file_type", fileType);
  return apiFetch<LessonResource>(
    `/courses/admin/${courseId}/lessons/${lessonId}/resources`,
    { method: "POST", body: form, ...protectedFetch }
  );
}

export async function deleteLessonResource(
  courseId: string,
  lessonId: string,
  resourceId: string
): Promise<void> {
  await apiFetch<void>(
    `/courses/admin/${courseId}/lessons/${lessonId}/resources/${resourceId}`,
    { method: "DELETE", ...protectedFetch }
  );
}

export async function getLessonNotes(
  courseId: string,
  lessonId: string,
  asAdmin = false
): Promise<import("@/lib/types").LessonNotes> {
  const path = asAdmin
    ? `/courses/admin/${courseId}/lessons/${lessonId}/notes`
    : `/student/courses/${courseId}/lessons/${lessonId}/notes`;
  return apiFetch(path, asAdmin ? protectedFetch : undefined);
}

export async function saveLessonNotes(
  courseId: string,
  lessonId: string,
  payload: import("@/lib/types").LessonNotes
): Promise<import("@/lib/types").LessonNotes> {
  return apiFetch(
    `/courses/admin/${courseId}/lessons/${lessonId}/notes`,
    { method: "PUT", body: JSON.stringify(payload), ...protectedFetch }
  );
}

export async function getLessonChapters(
  courseId: string,
  lessonId: string,
  asAdmin = false
): Promise<LessonChapter[]> {
  const path = asAdmin
    ? `/courses/admin/${courseId}/lessons/${lessonId}/chapters`
    : `/student/courses/${courseId}/lessons/${lessonId}/chapters`;
  return apiFetch<LessonChapter[]>(path, asAdmin ? protectedFetch : undefined);
}

export async function saveLessonChapters(
  courseId: string,
  lessonId: string,
  chapters: LessonChapter[]
): Promise<LessonChapter[]> {
  return apiFetch<LessonChapter[]>(
    `/courses/admin/${courseId}/lessons/${lessonId}/chapters`,
    {
      method: "PUT",
      body: JSON.stringify({ chapters }),
      ...protectedFetch,
    }
  );
}

export async function uploadLessonCaption(
  courseId: string,
  lessonId: string,
  srclang: string,
  file: File
): Promise<void> {
  const form = new FormData();
  form.append("srclang", srclang);
  form.append("file", file);
  await apiFetch<void>(
    `/courses/admin/${courseId}/lessons/${lessonId}/captions`,
    { method: "POST", body: form, ...protectedFetch }
  );
}

// ---- P1: Certificates ----
export async function getMyCertificates(): Promise<Certificate[]> {
  return apiFetch<Certificate[]>("/certificates/mine");
}

export interface AppNotification {
  id: string;
  type: string;
  title: string;
  body?: string | null;
  is_read: boolean;
  created_at: string;
}

export async function getNotifications(): Promise<{
  items: AppNotification[];
  unread_count: number;
}> {
  return apiFetch('/student/notifications', { suppressGlobalError: true });
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  await apiFetch(`/student/notifications/${notificationId}/read`, {
    method: 'POST',
    suppressGlobalError: true,
  });
}

export async function markAllNotificationsRead(): Promise<void> {
  await apiFetch('/student/notifications/read-all', {
    method: 'POST',
    suppressGlobalError: true,
  });
}

export async function verifyCertificate(
  token: string
): Promise<{
  student_name: string;
  course_title: string;
  issued_at: string;
  verify_token: string;
}> {
  return apiFetch(`/certificates/verify/${encodeURIComponent(token)}`);
}

// ---- Archives (deleted courses & students) ----
export interface ArchiveRecord {
  id: string;
  archive_type: 'course' | 'student';
  entity_id: string;
  title: string;
  stats: Record<string, unknown>;
  deleted_at: string;
  deleted_by_id: string;
  deleted_by_name?: string | null;
}

export interface ArchiveDetail extends ArchiveRecord {
  snapshot: Record<string, unknown>;
}

export async function getArchives(
  type?: 'course' | 'student'
): Promise<{ items: ArchiveRecord[]; total: number }> {
  const qs = type ? `?type=${type}` : '';
  return apiFetch(`/admin/archives${qs}`, protectedFetch);
}

export async function getArchiveDetail(archiveId: string): Promise<ArchiveDetail> {
  return apiFetch(`/admin/archives/${archiveId}`, protectedFetch);
}

export interface AdminStudentRow {
  id: string;
  email: string;
  full_name?: string | null;
  created_at: string;
  enrollment_count: number;
}

export async function getAdminStudents(): Promise<{
  items: AdminStudentRow[];
  total: number;
}> {
  return apiFetch('/admin/students', protectedFetch);
}

export async function removeAdminStudent(studentId: string): Promise<void> {
  await apiFetch<void>(`/admin/students/${studentId}`, {
    method: 'DELETE',
    ...protectedFetch,
  });
}

// Create-course wizard draft (Redis-backed)
export interface CreateCourseDraftPayload {
  title: string;
  description: string;
  price: string;
  category: string;
  level: string;
  enrollmentType: 'free' | 'paid';
  step: 1 | 2 | 3;
  publishImmediately: boolean;
  curriculum: Record<string, unknown>;
  thumbnailUrl?: string | null;
  thumbnailDataUrl?: string | null;
  thumbnailFilename?: string | null;
  thumbnailMimeType?: string | null;
  savedAt: number;
}

export async function uploadDraftThumbnail(file: File): Promise<{ thumbnail_url: string }> {
  const formData = new FormData();
  formData.append('file', file, file.name);
  return apiFetch<{ thumbnail_url: string }>('/courses/admin/create-draft/thumbnail', {
    method: 'POST',
    body: formData,
    ...protectedFetch,
  });
}

export async function fetchRemoteCreateCourseDraft(): Promise<CreateCourseDraftPayload | null> {
  try {
    return await apiFetch<CreateCourseDraftPayload>('/courses/admin/create-draft', protectedFetch);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    if (err instanceof ApiError && err.status === 503) return null;
    throw err;
  }
}

export async function saveRemoteCreateCourseDraft(
  draft: CreateCourseDraftPayload
): Promise<CreateCourseDraftPayload> {
  return apiFetch<CreateCourseDraftPayload>('/courses/admin/create-draft', {
    method: 'PUT',
    body: JSON.stringify(draft),
    ...protectedFetch,
  });
}

export async function deleteRemoteCreateCourseDraft(): Promise<void> {
  await apiFetch<void>('/courses/admin/create-draft', {
    method: 'DELETE',
    ...protectedFetch,
  });
}
