'use client';

import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { Card } from '@/components/ui/card';
import {
  loadLessonResources,
  readLessonResourcesCacheEntry,
} from '@/lib/lesson-learning-cache';
import type { LessonResource } from '@/lib/types';

interface LessonResourcesProps {
  courseId: string;
  lessonId: string;
}

function formatBytes(n: number | null | undefined): string {
  if (!n) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export function LessonResources({ courseId, lessonId }: LessonResourcesProps) {
  const [resources, setResources] = useState<LessonResource[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const cached = readLessonResourcesCacheEntry(courseId, lessonId, false);
    if (cached) {
      setResources(cached.data);
      setLoading(false);
    } else {
      setLoading(true);
    }

    void loadLessonResources(courseId, lessonId, false)
      .then((rows) => {
        if (!cancelled) setResources(rows);
      })
      .catch(() => {
        if (!cancelled) setResources(cached?.data ?? []);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [courseId, lessonId]);

  if (loading) {
    return <p className="text-sm text-muted-foreground">Loading resources…</p>;
  }

  if (resources.length === 0) {
    return null;
  }

  return (
    <Card className="p-4" data-testid="lesson-resources">
      <h3 className="mb-3 font-semibold">Downloads</h3>
      <ul className="space-y-2">
        {resources.map((r) => (
          <li key={r.id}>
            <a
              href={r.file_url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 text-sm text-primary hover:underline"
            >
              <Download className="h-4 w-4 shrink-0" />
              <span>{r.title}</span>
              {r.file_size_bytes ? (
                <span className="text-muted-foreground">({formatBytes(r.file_size_bytes)})</span>
              ) : null}
            </a>
          </li>
        ))}
      </ul>
    </Card>
  );
}
