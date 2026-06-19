'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useAuth } from '@/lib/auth-context';
import { StudentShell } from '@/components/lms/student-shell';
import { PageHeader } from '@/components/lms/page-header';
import { MaterialIcon } from '@/components/lms/material-icon';
import { Skeleton } from '@/components/ui/skeleton';
import { useMyCertificates } from '@/hooks/use-my-certificates';

export default function CertificatesPage() {
  const router = useRouter();
  const { isAuthenticated, loading: authLoading } = useAuth();
  const { certs, loading } = useMyCertificates();

  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated) {
      router.push('/auth/login');
    }
  }, [authLoading, isAuthenticated, router]);

  if (authLoading || (loading && certs.length === 0)) {
    return (
      <StudentShell activeNav="/dashboard/certificates">
        <PageHeader title="Certificates" description="Loading your certificates…" />
        <div className="space-y-4">
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-24 w-full rounded-xl" />
        </div>
      </StudentShell>
    );
  }

  return (
    <StudentShell activeNav="/dashboard/certificates">
      <PageHeader
        title="Certificates"
        description="Your earned certificates and verification links."
      />

      {certs.length === 0 ? (
        <div className="bg-surface-container rounded-xl border border-surface-variant p-padding-card flex flex-col items-center text-center gap-stack-md max-w-lg">
          <div className="w-14 h-14 rounded-full bg-secondary-container/20 text-secondary flex items-center justify-center">
            <MaterialIcon name="workspace_premium" filled size={28} />
          </div>
          <div>
            <h3 className="font-text-xl text-text-xl text-on-surface font-semibold mb-1">
              No certificates yet
            </h3>
            <p className="font-text-sm text-text-sm text-on-surface-variant">
              Complete a course to earn your first certificate.
            </p>
          </div>
          <Link
            href="/courses"
            className="inline-flex bg-primary hover:bg-primary-fixed-dim text-on-primary font-text-sm text-text-sm font-semibold py-3 px-6 rounded-lg transition-colors items-center gap-2"
          >
            Browse courses
            <MaterialIcon name="arrow_forward" size={18} />
          </Link>
        </div>
      ) : (
        <ul className="flex flex-col gap-gutter-grid">
          {certs.map((cert) => (
            <li key={cert.id}>
              <article className="bg-surface-container rounded-xl border border-surface-variant p-padding-card flex flex-col sm:flex-row sm:items-center justify-between gap-stack-md hover:border-outline-variant transition-colors">
                <div className="flex items-start gap-4 min-w-0">
                  <div className="w-12 h-12 shrink-0 rounded-full bg-secondary-container/20 text-secondary flex items-center justify-center">
                    <MaterialIcon name="workspace_premium" filled size={24} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-text-base text-text-base text-on-surface font-semibold truncate">
                      {cert.course_title}
                    </h3>
                    <p className="font-text-xs text-text-xs text-on-surface-variant mt-1">
                      Issued {new Date(cert.issued_at).toLocaleDateString(undefined, {
                        year: 'numeric',
                        month: 'long',
                        day: 'numeric',
                      })}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 sm:justify-end">
                  {cert.pdf_url && (
                    <a
                      href={cert.pdf_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-2 rounded-lg border border-outline-variant bg-surface-container-high px-4 py-2 font-text-sm text-text-sm text-on-surface hover:border-primary hover:text-primary transition-colors"
                    >
                      <MaterialIcon name="download" size={18} />
                      Download PDF
                    </a>
                  )}
                  <Link
                    href={`/certificates/verify/${cert.verify_token}`}
                    className="inline-flex items-center gap-2 rounded-lg bg-primary/10 border border-primary/30 px-4 py-2 font-text-sm text-text-sm font-medium text-primary hover:bg-primary/20 transition-colors"
                  >
                    <MaterialIcon name="verified" size={18} />
                    Verify
                  </Link>
                </div>
              </article>
            </li>
          ))}
        </ul>
      )}
    </StudentShell>
  );
}
