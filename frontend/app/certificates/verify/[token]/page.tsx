'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { StudentShell } from '@/components/lms/student-shell';
import { PageHeader } from '@/components/lms/page-header';
import { ShellStatePanel } from '@/components/lms/shell-state-panel';
import { MaterialIcon } from '@/components/lms/material-icon';
import { Skeleton } from '@/components/ui/skeleton';
import { verifyCertificate } from '@/lib/data-api';

export default function VerifyCertificatePage() {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<{
    student_name: string;
    course_title: string;
    issued_at: string;
  } | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) return;
    verifyCertificate(token)
      .then((res) =>
        setData({
          student_name: res.student_name,
          course_title: res.course_title,
          issued_at: res.issued_at,
        })
      )
      .catch(() => setError('Certificate not found or invalid link'))
      .finally(() => setLoading(false));
  }, [token]);

  return (
    <StudentShell activeNav="/dashboard/certificates">
      <PageHeader
        title="Certificate verification"
        description="Public record of course completion issued by Al-Qudwah."
        action={
          <Link
            href="/dashboard/certificates"
            className="inline-flex items-center gap-2 rounded-lg border border-outline-variant px-4 py-2 font-text-sm text-text-sm text-on-surface-variant transition-colors hover:border-primary hover:text-primary"
          >
            <MaterialIcon name="arrow_back" size={18} />
            Back to library
          </Link>
        }
      />

      {loading ? (
        <div className="flex justify-center">
          <Skeleton className="h-64 w-full max-w-xl rounded-xl" />
        </div>
      ) : error ? (
        <div className="flex justify-center">
          <ShellStatePanel
            tone="error"
            icon="error"
            title="Certificate not found"
            description={error}
            actionHref="/courses"
            actionLabel="Browse courses"
          />
        </div>
      ) : data ? (
        <div className="flex justify-center">
          <article className="bg-surface-container w-full max-w-xl rounded-xl border border-secondary/30 p-padding-card text-center">
          <div className="mx-auto mb-stack-md flex h-16 w-16 items-center justify-center rounded-full bg-secondary-container/20 text-secondary">
            <MaterialIcon name="verified" filled size={36} />
          </div>
          <p className="font-text-xs text-text-xs font-semibold uppercase tracking-widest text-secondary">
            Verified certificate
          </p>
          <h3 className="mt-3 font-text-2xl text-text-2xl font-bold text-on-surface">
            {data.student_name}
          </h3>
          <p className="mt-1 font-text-sm text-text-sm text-on-surface-variant">completed</p>
          <p className="mt-4 font-text-xl text-text-xl font-semibold text-primary">
            {data.course_title}
          </p>
          <p className="mt-4 font-text-sm text-text-sm text-on-surface-variant">
            Issued{' '}
            {new Date(data.issued_at).toLocaleDateString(undefined, {
              year: 'numeric',
              month: 'long',
              day: 'numeric',
            })}
          </p>
        </article>
        </div>
      ) : null}
    </StudentShell>
  );
}
