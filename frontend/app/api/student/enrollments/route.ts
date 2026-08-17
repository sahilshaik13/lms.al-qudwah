import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient, getAuthUser } from '@/lib/supabase-server';

export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const admin = createAdminClient();
  const { data: enrollments, error: enrollError } = await admin
    .from('enrollments')
    .select('*')
    .eq('student_id', user.id);

  if (enrollError) {
    return NextResponse.json({ error: enrollError.message }, { status: 500 });
  }

  if (!enrollments?.length) {
    return NextResponse.json([]);
  }

  const courseIds = [...new Set(enrollments.map((e) => e.course_id))];
  const { data: courses, error: coursesError } = await admin
    .from('courses')
    .select('*')
    .in('id', courseIds);

  if (coursesError) {
    return NextResponse.json({ error: coursesError.message }, { status: 500 });
  }

  const coursesById = Object.fromEntries((courses ?? []).map((c) => [c.id, c]));
  const result = enrollments.map((enrollment) => ({
    ...enrollment,
    courses: coursesById[enrollment.course_id] ?? null,
  }));

  return NextResponse.json(result);
}

export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { course_id } = await req.json();
  if (!course_id) {
    return NextResponse.json({ error: 'course_id is required' }, { status: 400 });
  }

  const admin = createAdminClient();
  const { error } = await admin.from('enrollments').insert({
    student_id: user.id,
    course_id,
    status: 'active',
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ success: true });
}
