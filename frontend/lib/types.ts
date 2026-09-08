export interface User {
  id: string;
  email: string;
  full_name: string;
  phone_number: string | null;
  profile_picture_svg?: string | null;
  profile_picture_url?: string | null;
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

export type VideoMode = 'single' | 'playlist' | 'module';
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
  category?: string | null;
  level?: string | null;
  instructor_id: string;
  price: number | string | null;
  is_subscription: boolean;
  thumbnail_url: string;
  status: 'draft' | 'published';
  show_on_website?: boolean;
  video_mode?: VideoMode;
  created_at: string;
  updated_at: string;
  sections?: Section[];
  available_coupons?: AvailableCouponOffer[];
}

export interface CourseDeleteImpact {
  course_id: string;
  course_title: string;
  enrollments: number;
  enrolled_students: number;
  payments: number;
  revenue: number;
  payments_preserved: number;
  revenue_preserved: number;
  payments_deleted: number;
  lessons: number;
  modules: number;
  reviews: number;
  announcements: number;
  certificates: number;
}

export interface Section {
  id: string;
  course_id: string;
  title: string;
  order_index: number;
  has_quiz?: boolean;
  created_at: string;
  lessons?: Lesson[];
}

export interface LessonChapter {
  title: string;
  start_seconds: number;
  end_seconds?: number | null;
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
  has_quiz?: boolean;
  chapters?: LessonChapter[];
  captions_available?: boolean;
  caption_languages?: string[];
  instructor_notes?: string | null;
  key_takeaways?: string[];
}

export interface LessonNotes {
  instructor_notes?: string | null;
  key_takeaways: string[];
}

export interface QuizOption {
  id: string;
  text: string;
  is_correct?: boolean;
}

export interface QuizQuestion {
  id: string;
  question: string;
  type: 'mcq' | 'true_false';
  options?: QuizOption[];
  explanation?: string | null;
  points?: number;
  position: number;
  lesson_id?: string | null;
}

export interface QuizLockedLesson {
  lesson_id: string;
  lesson_title: string;
  question_count: number;
}

export interface StudentQuiz {
  id: string;
  section_id: string;
  title: string;
  pass_score: number;
  attempts_allowed: number;
  attempts_used: number;
  best_score: number | null;
  passed: boolean;
  show_answers?: boolean;
  trigger_at_seconds?: number | null;
  trigger_lesson_id?: string | null;
  questions: QuizQuestion[];
  locked_lessons?: QuizLockedLesson[];
  all_questions_unlocked?: boolean;
}

export interface QuizAnswerReview {
  question_id: string;
  correct: boolean;
  your_answer?: string | null;
  correct_answer?: string | null;
  explanation?: string | null;
}

export interface QuizSubmitResult {
  score: number;
  passed: boolean;
  attempts_used: number;
  attempts_remaining: number;
  correct_count: number;
  total_questions: number;
  attempt_number: number;
  review?: QuizAnswerReview[] | null;
}

export interface LessonResource {
  id: string;
  lesson_id: string;
  title: string;
  file_url: string;
  file_type?: string | null;
  file_size_bytes?: number | null;
  position: number;
  created_at: string;
}

export interface Certificate {
  id: string;
  course_id: string;
  course_title: string;
  issued_at: string;
  verify_token: string;
  pdf_url?: string | null;
}

export interface Enrollment {
  id: string;
  student_id: string;
  course_id: string;
  enrollment_date: string;
  status: 'active' | 'completed';
  progress_percentage?: number;
  last_lesson_id?: string | null;
  last_lesson_title?: string | null;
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

export interface LessonAnalytics {
  lesson_id: string;
  lesson_title: string;
  unique_viewers: number;
  total_watch_seconds: number;
  completed_count: number;
  peak_seconds: number | null;
  peak_drop_off_seconds: number | null;
  retention: RetentionBucket[];
  skip_forward: RetentionBucket[];
  skip_backward: RetentionBucket[];
  drop_offs: RetentionBucket[];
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

export interface CheckoutIntentResponse {
  requires_payment: boolean;
  client_secret: string | null;
  payment_intent_id: string | null;
  amount: number;
  currency: string;
  original_price: number;
  discount_amount: number;
  final_price: number;
  coupon_code: string | null;
}

export interface CheckoutCompleteResponse {
  enrolled: boolean;
  course_id: string;
  enrollment_id: string;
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
}

export interface LessonSearchResult {
  lesson_id: string;
  section_id: string;
  section_title: string;
  lesson_title: string;
  order_index: number;
}

export interface LearningStreak {
  current_streak: number;
  active_today: boolean;
  longest_streak: number;
}

export interface StudentLessonNote {
  id: string;
  lesson_id: string;
  lesson_title?: string | null;
  section_title?: string | null;
  content: string;
  timestamp_sec?: number | null;
  created_at: string;
  updated_at: string;
}

export interface CourseReview {
  id: string;
  course_id: string;
  student_id: string;
  student_name: string;
  rating: number;
  review_text?: string | null;
  created_at: string;
}

export interface CourseRatingSummary {
  avg_rating: number;
  total_reviews: number;
  reviews: CourseReview[];
}

export interface CourseStudentItem {
  student_id: string;
  enrollment_id: string;
  full_name: string;
  email: string;
  enrolled_at: string;
  progress_pct: number;
  last_active?: string | null;
  completed: boolean;
}

export interface CourseAnnouncement {
  id: string;
  course_id: string;
  instructor_id: string;
  title: string;
  body: string;
  created_at: string;
}

export interface Coupon {
  id: string;
  code: string;
  discount_type: 'percent' | 'fixed';
  discount_val: number;
  max_uses?: number | null;
  used_count: number;
  expires_at?: string | null;
  course_id?: string | null;
  course_title?: string | null;
  is_active: boolean;
  first_enrollment_only?: boolean;
  created_at: string;
}

export interface CouponValidation {
  code: string;
  discount_type: 'percent' | 'fixed';
  discount_val: number;
  original_price: number;
  discount_amount: number;
  final_price: number;
  covers_full_price: boolean;
}

export interface AvailableCouponOffer {
  code: string;
  discount_type: 'percent' | 'fixed';
  discount_val: number;
  discount_label: string;
  original_price: number;
  discount_amount: number;
  final_price: number;
  covers_full_price: boolean;
  first_enrollment_only?: boolean;
}
