export interface User {
  id: string;
  email: string;
  full_name: string;
  role: 'student' | 'admin';
  created_at: string;
}

export interface Course {
  id: string;
  title: string;
  description: string;
  instructor_id: string;
  price: number;
  is_subscription: boolean;
  thumbnail_url: string;
  status: 'draft' | 'published';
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
  youtube_url: string;
  order_index: number;
  duration_minutes: number;
  created_at: string;
}

export interface Enrollment {
  id: string;
  student_id: string;
  course_id: string;
  enrollment_date: string;
  status: 'active' | 'completed';
  courses?: Course;
}

export interface Progress {
  id: string;
  enrollment_id: string;
  lesson_id: string;
  is_completed: boolean;
  completed_at: string;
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
