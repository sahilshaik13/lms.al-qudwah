'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { AdminShell } from '@/components/lms/admin-shell';
import { MaterialIcon } from '@/components/lms/material-icon';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  getCourseStudents,
  resetCourseStudentProgress,
  unenrollCourseStudent,
} from '@/lib/data-api';
import type { CourseStudentItem } from '@/lib/types';
import { formatApiError } from '@/lib/format-api-error';

export default function CourseStudentsPage() {
  const { courseId } = useParams<{ courseId: string }>();
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [students, setStudents] = useState<CourseStudentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!courseId) return;
    setLoading(true);
    try {
      const data = await getCourseStudents(courseId);
      setStudents(data.items);
      setError('');
    } catch (err) {
      setError(formatApiError(err, 'Failed to load students'));
    } finally {
      setLoading(false);
    }
  }, [courseId]);

  useEffect(() => {
    if (authLoading) return;
    if (!user || user.role !== 'admin') {
      router.push('/auth/login');
      return;
    }
    void refresh();
  }, [authLoading, user, router, refresh]);

  const handleUnenroll = async (studentId: string) => {
    if (!courseId || !confirm('Remove this student from the course?')) return;
    setBusyId(studentId);
    try {
      await unenrollCourseStudent(courseId, studentId);
      await refresh();
    } catch (err) {
      setError(formatApiError(err, 'Unenroll failed'));
    } finally {
      setBusyId(null);
    }
  };

  const handleReset = async (studentId: string) => {
    if (!courseId || !confirm('Reset all progress for this student?')) return;
    setBusyId(studentId);
    try {
      await resetCourseStudentProgress(courseId, studentId);
      await refresh();
    } catch (err) {
      setError(formatApiError(err, 'Reset failed'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AdminShell activeNav="/admin/courses">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex items-center gap-3">
          <Link
            href={`/admin/courses/${courseId}`}
            className="p-2 rounded-full hover:bg-surface-container-high"
          >
            <MaterialIcon name="arrow_back" size={20} />
          </Link>
          <h1 className="text-xl font-bold text-on-surface">Course students</h1>
        </div>

        {error && <p className="text-sm text-error">{error}</p>}

        {loading ? (
          <Skeleton className="h-64 w-full rounded-xl" />
        ) : students.length === 0 ? (
          <p className="text-on-surface-variant">No students enrolled yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-surface-variant">
            <table className="w-full text-sm">
              <thead className="bg-surface-container text-left text-on-surface-variant">
                <tr>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Progress</th>
                  <th className="px-4 py-3">Last active</th>
                  <th className="px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                {students.map((student) => (
                  <tr key={student.student_id} className="border-t border-surface-variant">
                    <td className="px-4 py-3">
                      <p className="font-medium text-on-surface">{student.full_name}</p>
                      <p className="text-xs text-on-surface-variant">{student.email}</p>
                    </td>
                    <td className="px-4 py-3">
                      {student.progress_pct.toFixed(0)}%
                      {student.completed && (
                        <span className="ml-2 text-xs text-emerald-400">Completed</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-on-surface-variant">
                      {student.last_active
                        ? new Date(student.last_active).toLocaleDateString()
                        : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busyId === student.student_id}
                          onClick={() => void handleReset(student.student_id)}
                        >
                          Reset
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          disabled={busyId === student.student_id}
                          onClick={() => void handleUnenroll(student.student_id)}
                        >
                          Remove
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AdminShell>
  );
}
