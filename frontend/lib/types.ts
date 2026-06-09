export interface User {
  id: string;
  email: string;
  full_name: string;
  phone_number: string | null;
  role: 'student' | 'admin';
  created_at: string;
  mfa_totp_enabled?: boolean;
  mfa_phone_otp_enabled?: boolean;
  login_email_password_enabled?: boolean;
  login_email_password_totp_enabled?: boolean;
  login_phone_otp_enabled?: boolean;
  passkey_enabled?: boolean;
  primary_login_method?: string;
}

export type VideoMode = 'single' | 'playlist';
export type LessonVideoStatus =
  | 'pending_upload'
  | 'preparing'
  | 'uploading'
  | 'uploaded'
  | 'processing'
  | 'ready'
  | 'failed';

export interface Course {
  id: string;
  title: string;
  description: string;
  instructor_id: string;
  price: number | string | null;
  is_subscription: boolean;
  thumbnail_url: string;
  status: 'draft' | 'published';
  video_mode?: VideoMode;
  created_at: string;
  updated_at: string;
  sections?: Section[];
}

export interface Section {
  id: string;
  course_id: string;
  title: string;
  order_index: number;
  created_at: string;
  lessons?: Lesson[];
}

export interface Lesson {
  id: string;
  section_id: string;
  title: string;
  description: string;
  order_index: number;
  duration_minutes: number;
  created_at: string;
  video_asset_id?: string | null;
  video_status?: LessonVideoStatus;
  video_duration_seconds?: number | null;
  video_max_height?: number | null;
  /** Public / enrolled curriculum */
  has_video?: boolean;
  is_preview?: boolean;
}

export interface Enrollment {
  id: string;
  student_id: string;
  course_id: string;
  enrollment_date: string;
  status: 'active' | 'completed';
  progress_percentage?: number;
  last_lesson_id?: string | null;
  last_watched_at?: string | null;
  courses?: Course;
}

export interface Progress {
  id: string;
  enrollment_id: string;
  lesson_id: string;
  is_completed: boolean;
  completed_at: string;
}

export interface RetentionBucket {
  start_seconds: number;
  view_count: number;
}

export interface LessonComment {
  id: string;
  lesson_id: string;
  user_id: string;
  user_name: string;
  body: string;
  created_at: string;
}

export interface LessonAnalytics {
  lesson_id: string;
  lesson_title: string;
  unique_viewers: number;
  total_watch_seconds: number;
  completed_count: number;
  likes: number;
  dislikes: number;
  comments_count: number;
  peak_seconds: number | null;
  peak_drop_off_seconds: number | null;
  retention: RetentionBucket[];
  skip_forward: RetentionBucket[];
  skip_backward: RetentionBucket[];
  drop_offs: RetentionBucket[];
  comments: LessonComment[];
}

export interface Payment {
  id: string;
  student_id: string;
  course_id: string;
  stripe_payment_intent_id: string;
  amount: number;
  currency: string;
  status: 'pending' | 'completed' | 'failed';
  payment_date: string;
}

export interface Subscription {
  id: string;
  student_id: string;
  stripe_subscription_id: string;
  status: 'active' | 'paused' | 'canceled';
  current_period_start: string;
  current_period_end: string;
  created_at: string;
}

export type AnalyticsPeriod = 'monthly' | 'quarterly' | 'half_yearly' | 'annual';

export interface TimeseriesPoint {
  period: string;
  label: string;
  enrollments: number;
  revenue: number;
  completions: number;
  likes: number;
  comments: number;
  watch_seconds: number;
  unique_viewers: number;
}

export interface TimeseriesResponse {
  period: AnalyticsPeriod;
  points: TimeseriesPoint[];
  totals: TimeseriesPoint;
}

export interface VideoAnalyticsSummary {
  course_id: string;
  course_title: string;
  lesson_id: string;
  lesson_title: string;
  unique_viewers: number;
  total_watch_seconds: number;
  completed_count: number;
  likes: number;
  comments_count: number;
}
