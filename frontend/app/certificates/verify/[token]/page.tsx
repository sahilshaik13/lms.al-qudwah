'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Header } from '@/components/header';
import { Card } from '@/components/ui/card';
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
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container mx-auto max-w-lg px-4 py-16">
        {loading ? (
          <Skeleton className="h-48 w-full" />
        ) : error ? (
          <Card className="p-8 text-center text-destructive">{error}</Card>
        ) : data ? (
          <Card className="p-8 text-center space-y-4 border-green-600/30">
            <p className="text-sm uppercase tracking-widest text-muted-foreground">
              Verified certificate
            </p>
            <h1 className="text-2xl font-bold">{data.student_name}</h1>
            <p className="text-muted-foreground">completed</p>
            <p className="text-xl font-semibold text-primary">{data.course_title}</p>
            <p className="text-sm text-muted-foreground">
              Issued {new Date(data.issued_at).toLocaleDateString(undefined, {
                year: 'numeric',
                month: 'long',
                day: 'numeric',
              })}
            </p>
          </Card>
        ) : null}
      </main>
    </div>
  );
}
