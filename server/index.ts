import express, { Express, Request, Response } from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import Stripe from 'stripe';

dotenv.config({ path: '.env.local' });

const app: Express = express();
const PORT = process.env.PORT || 5000;

// Initialize Supabase
const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || '',
  process.env.SUPABASE_SERVICE_ROLE_KEY || ''
);

// Initialize Stripe
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || '');

// Middleware
app.use(cors());
app.use(express.json());

// Health check
app.get('/api/health', (req: Request, res: Response) => {
  res.json({ status: 'ok' });
});

// ==================== AUTHENTICATION ====================

// Register user
app.post('/api/auth/register', async (req: Request, res: Response) => {
  try {
    const { email, password, full_name } = req.body;

    // Create user in Supabase Auth
    const { data: authData, error: authError } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });

    if (authError) throw authError;

    // Create user profile
    const { error: profileError } = await supabase
      .from('users')
      .insert({
        id: authData.user.id,
        email,
        full_name,
        role: 'student',
      });

    if (profileError) throw profileError;

    res.json({ success: true, user: authData.user });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

// ==================== COURSES ====================

// Get all published courses
app.get('/api/courses', async (req: Request, res: Response) => {
  try {
    const { data, error } = await supabase
      .from('courses')
      .select('*')
      .eq('status', 'published')
      .order('created_at', { ascending: false });

    if (error) throw error;
    res.json(data);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

// Get single course with sections and lessons
app.get('/api/courses/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const { data: course, error: courseError } = await supabase
      .from('courses')
      .select('*')
      .eq('id', id)
      .eq('status', 'published')
      .single();

    if (courseError) throw courseError;

    const { data: sections, error: sectionsError } = await supabase
      .from('sections')
      .select('*')
      .eq('course_id', id)
      .order('order_index');

    if (sectionsError) throw sectionsError;

    const sectionIds = sections.map((s) => s.id);
    let lessons = [];

    if (sectionIds.length > 0) {
      const { data: lessonsData, error: lessonsError } = await supabase
        .from('lessons')
        .select('*')
        .in('section_id', sectionIds)
        .order('order_index');

      if (lessonsError) throw lessonsError;
      lessons = lessonsData;
    }

    res.json({
      ...course,
      sections: sections.map((section) => ({
        ...section,
        lessons: lessons.filter((l) => l.section_id === section.id),
      })),
    });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

// ==================== ENROLLMENTS ====================

// Get student enrollments
app.get('/api/student/enrollments/:studentId', async (req: Request, res: Response) => {
  try {
    const { studentId } = req.params;

    const { data: enrollments, error } = await supabase
      .from('enrollments')
      .select('*, courses(*)')
      .eq('student_id', studentId);

    if (error) throw error;
    res.json(enrollments);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

// Get enrollment with progress
app.get('/api/enrollments/:enrollmentId/progress', async (req: Request, res: Response) => {
  try {
    const { enrollmentId } = req.params;

    const { data: progress, error } = await supabase
      .from('progress')
      .select('*')
      .eq('enrollment_id', enrollmentId);

    if (error) throw error;

    const totalLessons = await supabase
      .from('enrollments')
      .select('courses(sections(lessons(id)))')
      .eq('id', enrollmentId)
      .single();

    res.json({ progress });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

// Mark lesson as complete
app.post('/api/progress/complete', async (req: Request, res: Response) => {
  try {
    const { enrollment_id, lesson_id } = req.body;

    const { data, error } = await supabase
      .from('progress')
      .upsert({
        enrollment_id,
        lesson_id,
        is_completed: true,
        completed_at: new Date().toISOString(),
      });

    if (error) throw error;
    res.json(data);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

// ==================== PAYMENTS ====================

// Create checkout session
app.post('/api/payments/checkout', async (req: Request, res: Response) => {
  try {
    const { courseId, studentId, courseName, coursePrice } = req.body;

    const session = await stripe.checkout.sessions.create({
      payment_method_types: ['card'],
      line_items: [
        {
          price_data: {
            currency: 'usd',
            product_data: {
              name: courseName,
            },
            unit_amount: Math.round(coursePrice * 100),
          },
          quantity: 1,
        },
      ],
      mode: 'payment',
      success_url: `${process.env.BACKEND_URL}/payment-success?courseId=${courseId}&studentId=${studentId}`,
      cancel_url: `${process.env.BACKEND_URL}/payment-cancel`,
      metadata: {
        courseId,
        studentId,
      },
    });

    res.json({ sessionId: session.id });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

// Handle Stripe webhook
app.post('/api/webhooks/stripe', express.raw({ type: 'application/json' }), async (req: Request, res: Response) => {
  const sig = req.headers['stripe-signature'] as string;
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET || '';

  try {
    const event = stripe.webhooks.constructEvent(req.body, sig, webhookSecret);

    if (event.type === 'checkout.session.completed') {
      const session = event.data.object as any;
      const { courseId, studentId } = session.metadata;

      // Create enrollment
      await supabase
        .from('enrollments')
        .insert({
          student_id: studentId,
          course_id: courseId,
          status: 'active',
        });

      // Record payment
      await supabase
        .from('payments')
        .insert({
          student_id: studentId,
          course_id: courseId,
          stripe_payment_intent_id: session.payment_intent,
          amount: session.amount_total / 100,
          status: 'completed',
        });
    }

    res.json({ received: true });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

// ==================== ADMIN ====================

// Create course (admin only)
app.post('/api/admin/courses', async (req: Request, res: Response) => {
  try {
    const { title, description, instructor_id, price, is_subscription } = req.body;

    const { data, error } = await supabase
      .from('courses')
      .insert({
        title,
        description,
        instructor_id,
        price,
        is_subscription,
        status: 'draft',
      })
      .select();

    if (error) throw error;
    res.json(data[0]);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

// Create section
app.post('/api/admin/sections', async (req: Request, res: Response) => {
  try {
    const { course_id, title, order_index } = req.body;

    const { data, error } = await supabase
      .from('sections')
      .insert({
        course_id,
        title,
        order_index,
      })
      .select();

    if (error) throw error;
    res.json(data[0]);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

// Create lesson
app.post('/api/admin/lessons', async (req: Request, res: Response) => {
  try {
    const { section_id, title, description, youtube_url, order_index, duration_minutes } = req.body;

    const { data, error } = await supabase
      .from('lessons')
      .insert({
        section_id,
        title,
        description,
        youtube_url,
        order_index,
        duration_minutes,
      })
      .select();

    if (error) throw error;
    res.json(data[0]);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

// Publish course
app.patch('/api/admin/courses/:id/publish', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const { data, error } = await supabase
      .from('courses')
      .update({ status: 'published' })
      .eq('id', id)
      .select();

    if (error) throw error;
    res.json(data[0]);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

// Get course students
app.get('/api/admin/courses/:courseId/students', async (req: Request, res: Response) => {
  try {
    const { courseId } = req.params;

    const { data, error } = await supabase
      .from('enrollments')
      .select('*, users(email, full_name)')
      .eq('course_id', courseId);

    if (error) throw error;
    res.json(data);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

// Get admin analytics
app.get('/api/admin/analytics/:instructorId', async (req: Request, res: Response) => {
  try {
    const { instructorId } = req.params;

    const { data: courses, error: coursesError } = await supabase
      .from('courses')
      .select('id')
      .eq('instructor_id', instructorId);

    if (coursesError) throw coursesError;

    const courseIds = courses.map((c) => c.id);
    let totalStudents = 0;
    let totalRevenue = 0;

    if (courseIds.length > 0) {
      const { data: payments, error: paymentsError } = await supabase
        .from('payments')
        .select('amount')
        .in('course_id', courseIds)
        .eq('status', 'completed');

      if (paymentsError) throw paymentsError;

      totalRevenue = payments.reduce((sum, p) => sum + (p.amount || 0), 0);

      const { data: enrollments, error: enrollmentsError } = await supabase
        .from('enrollments')
        .select('id')
        .in('course_id', courseIds);

      if (enrollmentsError) throw enrollmentsError;
      totalStudents = enrollments.length;
    }

    res.json({
      totalCourses: courses.length,
      totalStudents,
      totalRevenue,
    });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

// Start server
app.listen(PORT, () => {
  console.log(`[v0] Server running on http://localhost:${PORT}`);
});
