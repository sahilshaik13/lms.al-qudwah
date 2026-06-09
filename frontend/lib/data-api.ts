// FastAPI data layer - replaces Supabase direct calls
import { apiFetch, UserResponse } from "./api-client";
import { getApiBaseUrl } from "./backend-health";
import { ApiError, clearStoredSession } from "./auth-session";
import {
  Course,
  Enrollment,
  Progress,
  LessonAnalytics,
  AnalyticsPeriod,
  TimeseriesResponse,
  VideoAnalyticsSummary,
  LessonVideoStatus,
} from "./types";

/** Authenticated admin calls — redirect to login on 401, no global error toast. */
const protectedFetch = {
  skipAuthRedirect: false,
  suppressGlobalError: true,
} as const;

// Course endpoints
export async function getCourses(): Promise<Course[]> {
  const courses = await apiFetch<Course[]>("/courses/public");
  return courses;
}

export async function getCourse(id: string): Promise<Course | null> {
  try {
    const course = await apiFetch<Course>(`/courses/public/${id}`);
    return course;
  } catch (error) {
    return null;
  }
}

export async function getEnrolledCourse(courseId: string): Promise<Course> {
  return apiFetch<Course>(`/student/courses/${courseId}`);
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
export async function getStudentEnrollments(): Promise<Enrollment[]> {
  const enrollments = await apiFetch<(Enrollment & { course?: Enrollment["courses"] })[]>(
    "/student/my-enrollments"
  );
  // Backend returns `course` (singular); the UI expects `courses`.
  return enrollments.map((e) => ({ ...e, courses: e.courses ?? e.course }));
}

export async function createEnrollment(courseId: string): Promise<void> {
  await apiFetch<void>("/student/enroll", {
    method: "POST",
    body: JSON.stringify({ course_id: courseId }),
  });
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
  video_mode: "single" | "playlist";
  section_title?: string;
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
}

// Course management (admin only)
export async function createCourse(courseData: {
  title: string;
  description?: string;
  price?: number | string | null;
  is_subscription?: boolean;
  thumbnail_url?: string;
  video_mode?: "single" | "playlist";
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
  price?: number | string | null;
  is_subscription?: boolean;
  thumbnail_url?: string;
  video_mode?: "single" | "playlist";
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
    is_subscription?: boolean;
    thumbnail_url?: string;
    video_mode?: "single" | "playlist";
    status?: "draft" | "published";
  }
): Promise<Course> {
  return apiFetch<Course>(`/courses/admin/${courseId}`, {
    method: "PATCH",
    body: JSON.stringify(courseData),
  });
}

export async function uploadCourseThumbnail(courseId: string, file: File): Promise<Course> {
  const API_BASE_URL = getApiBaseUrl();

  const formData = new FormData();
  formData.append("file", file);

  const response = await fetch(`${API_BASE_URL}/courses/admin/${courseId}/thumbnail`, {
    method: "POST",
    credentials: "include",
    body: formData,
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));

    if (response.status === 401 && typeof window !== "undefined") {
      clearStoredSession();
      const path = window.location.pathname;
      if (!path.startsWith("/auth/")) {
        window.location.href = `/auth/login?redirect=${encodeURIComponent(path)}`;
      }
    }

    const detail = errorData.detail;
    const message =
      typeof detail === "string"
        ? detail
        : Array.isArray(detail)
          ? detail.map((item: { msg?: string }) => item.msg || String(item)).join(", ")
          : `HTTP error! status: ${response.status}`;
    throw new Error(message);
  }

  return response.json();
}

export async function createStreamUploadSession(
  filename: string,
  maxDurationSeconds: number = 21600
): Promise<StreamUploadSession> {
  return apiFetch<StreamUploadSession>("/courses/admin/videos/upload-session", {
    method: "POST",
    body: JSON.stringify({
      filename,
      max_duration_seconds: maxDurationSeconds,
    }),
  });
}

export async function uploadToBunnyTus(
  session: StreamUploadSession,
  file: File,
  onProgress?: (percent: number) => void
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
        title: file.name,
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

/** Returns null when the asset no longer exists in Bunny (stale draft / deleted video). */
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

export async function syncCourseContent(
  courseId: string,
  content: CourseContentPayload
): Promise<Course> {
  return apiFetch<Course>(`/courses/admin/${courseId}/content`, {
    method: "PUT",
    body: JSON.stringify(content),
  });
}

export async function deleteCourse(courseId: string): Promise<void> {
  await apiFetch<void>(`/courses/admin/${courseId}`, {
    method: "DELETE",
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

export async function reactToLesson(
  courseId: string,
  lessonId: string,
  reaction: "like" | "dislike"
): Promise<void> {
  await apiFetch<void>(`/student/courses/${courseId}/lessons/${lessonId}/react`, {
    method: "POST",
    body: JSON.stringify({ reaction }),
  });
}

export async function commentOnLesson(
  courseId: string,
  lessonId: string,
  body: string
): Promise<void> {
  await apiFetch<void>(`/student/courses/${courseId}/lessons/${lessonId}/comments`, {
    method: "POST",
    body: JSON.stringify({ body }),
  });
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
  const courses = await apiFetch<Course[]>("/courses/admin");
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
