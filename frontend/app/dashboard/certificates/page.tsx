'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Download, ExternalLink } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { Header } from '@/components/header';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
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

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container mx-auto max-w-3xl px-4 py-12 space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-3xl font-bold">My certificates</h1>
          <Button variant="outline" asChild>
            <Link href="/dashboard">Back to dashboard</Link>
          </Button>
        </div>

        {loading ? (
          <Skeleton className="h-32 w-full" />
        ) : certs.length === 0 ? (
          <Card className="p-6 text-muted-foreground">
            Complete a course to earn your first certificate.
          </Card>
        ) : (
          <ul className="space-y-4">
            {certs.map((cert) => (
              <li key={cert.id}>
                <Card className="p-4 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="font-semibold">{cert.course_title}</p>
                    <p className="text-sm text-muted-foreground">
                      Issued {new Date(cert.issued_at).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {cert.pdf_url && (
                      <Button size="sm" variant="outline" asChild>
                        <a href={cert.pdf_url} target="_blank" rel="noreferrer">
                          <Download className="mr-1 h-4 w-4" />
                          PDF
                        </a>
                      </Button>
                    )}
                    <Button size="sm" variant="secondary" asChild>
                      <Link href={`/certificates/verify/${cert.verify_token}`}>
                        <ExternalLink className="mr-1 h-4 w-4" />
                        Verify link
                      </Link>
                    </Button>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
