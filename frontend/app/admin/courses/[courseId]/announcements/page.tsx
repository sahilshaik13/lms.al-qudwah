'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { AdminShell } from '@/components/lms/admin-shell';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  createCourseAnnouncement,
  getAdminCourseAnnouncements,
} from '@/lib/data-api';
import type { CourseAnnouncement } from '@/lib/types';
import { formatApiError } from '@/lib/format-api-error';

export default function CourseAnnouncementsPage() {
  const { courseId } = useParams<{ courseId: string }>();
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [announcements, setAnnouncements] = useState<CourseAnnouncement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [posting, setPosting] = useState(false);

  const refresh = useCallback(async () => {
    if (!courseId) return;
    setLoading(true);
    try {
      const rows = await getAdminCourseAnnouncements(courseId);
      setAnnouncements(rows);
      setError('');
    } catch (err) {
      setError(formatApiError(err, 'Failed to load announcements'));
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

  const handlePost = async () => {
    if (!courseId || !title.trim() || !body.trim()) return;
    setPosting(true);
    setError('');
    try {
      await createCourseAnnouncement(courseId, {
        title: title.trim(),
        body: body.trim(),
      });
      setTitle('');
      setBody('');
      await refresh();
    } catch (err) {
      setError(formatApiError(err, 'Could not post announcement'));
    } finally {
      setPosting(false);
    }
  };

  return (
    <AdminShell activeNav="/admin/courses">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center gap-3">
          <Button variant="outline" size="sm" asChild>
            <Link href={`/admin/courses/${courseId}`}>Back to course</Link>
          </Button>
          <h2 className="font-text-2xl text-text-2xl text-on-surface">Announcements</h2>
        </div>

        <div className="rounded-xl border border-surface-variant bg-surface-container-low p-5 space-y-3">
          <h3 className="font-semibold text-on-surface">Post update</h3>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title"
            className="w-full rounded-lg border border-surface-variant bg-surface-container px-3 py-2 text-sm"
          />
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={5}
            placeholder="Message for enrolled students…"
            className="w-full rounded-lg border border-surface-variant bg-surface-container px-3 py-2 text-sm"
          />
          <Button onClick={() => void handlePost()} disabled={posting || !title.trim() || !body.trim()}>
            {posting ? 'Posting…' : 'Post announcement'}
          </Button>
          <p className="text-xs text-on-surface-variant">
            Notifies enrolled students in-app and sends email when Resend is configured.
          </p>
        </div>

        {error ? <p className="text-sm text-error">{error}</p> : null}

        {loading ? (
          <Skeleton className="h-32 w-full rounded-xl" />
        ) : announcements.length === 0 ? (
          <p className="text-sm text-on-surface-variant">No announcements yet.</p>
        ) : (
          <ul className="space-y-3">
            {announcements.map((item) => (
              <li
                key={item.id}
                className="rounded-xl border border-surface-variant bg-surface-container-low p-4"
              >
                <p className="font-semibold text-on-surface">{item.title}</p>
                <p className="text-xs text-on-surface-variant mt-1">
                  {new Date(item.created_at).toLocaleString()}
                </p>
                <p className="text-sm text-on-surface-variant mt-2 whitespace-pre-wrap">
                  {item.body}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </AdminShell>
  );
}
