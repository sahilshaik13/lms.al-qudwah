'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { MaterialIcon } from '@/components/lms/material-icon';
import {
  deleteLessonResource,
  uploadLessonResource,
} from '@/lib/data-api';
import {
  loadLessonResources,
  readLessonResourcesCacheEntry,
  writeLessonResourcesCache,
} from '@/lib/lesson-learning-cache';
import type { LessonResource } from '@/lib/types';

function formatBytes(n: number | null | undefined): string {
  if (!n) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

interface LessonResourcesEditorProps {
  courseId: string;
  lessonId: string;
  disabled?: boolean;
  onDirty?: () => void;
  onSaved?: () => void;
  saveError?: string;
}

export function LessonResourcesEditor({
  courseId,
  lessonId,
  disabled,
  onDirty,
  onSaved,
  saveError,
}: LessonResourcesEditorProps) {
  const [resources, setResources] = useState<LessonResource[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(
    async (options?: { silent?: boolean }) => {
      const silent = options?.silent ?? false;
      if (!silent) {
        setLoading(true);
      }
      setError('');
      try {
        const rows = await loadLessonResources(courseId, lessonId, true);
        setResources(rows);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load resources');
      } finally {
        if (!silent) {
          setLoading(false);
        }
      }
    },
    [courseId, lessonId]
  );

  useEffect(() => {
    const cached = readLessonResourcesCacheEntry(courseId, lessonId, true);
    if (cached) {
      setResources(cached.data);
      setLoading(false);
    } else {
      setLoading(true);
    }

    void load({ silent: Boolean(cached) });
  }, [courseId, lessonId, load]);

  const handleUpload = async (file: File | null) => {
    if (!file?.size) return;
    setUploading(true);
    setMessage('');
    setError('');
    try {
      const created = await uploadLessonResource(
        courseId,
        lessonId,
        title.trim() || file.name,
        file
      );
      setResources((prev) => {
        const next = [...prev, created];
        writeLessonResourcesCache(courseId, lessonId, next, true);
        writeLessonResourcesCache(courseId, lessonId, next, false);
        return next;
      });
      setTitle('');
      setMessage('Resource uploaded');
      onSaved?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleRemove = async (resourceId: string) => {
    setError('');
    try {
      await deleteLessonResource(courseId, lessonId, resourceId);
      setResources((prev) => {
        const next = prev.filter((row) => row.id !== resourceId);
        writeLessonResourcesCache(courseId, lessonId, next, true);
        writeLessonResourcesCache(courseId, lessonId, next, false);
        return next;
      });
      setMessage('Resource removed');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Remove failed');
    }
  };

  if (loading) {
    return <p className="text-xs text-on-surface-variant">Loading resources…</p>;
  }

  return (
    <div className="space-y-3">
      {resources.length > 0 ? (
        <ul className="space-y-2">
          {resources.map((r) => (
            <li
              key={r.id}
              className="flex items-center justify-between gap-3 rounded-lg border border-outline-variant bg-surface-container-low px-3 py-2"
            >
              <a
                href={r.file_url}
                target="_blank"
                rel="noreferrer"
                className="flex min-w-0 items-center gap-2 text-sm text-primary hover:underline"
              >
                <MaterialIcon name="download" size={16} className="shrink-0" />
                <span className="truncate">{r.title}</span>
                {r.file_size_bytes ? (
                  <span className="text-xs text-on-surface-variant shrink-0">
                    ({formatBytes(r.file_size_bytes)})
                  </span>
                ) : null}
              </a>
              <button
                type="button"
                disabled={disabled}
                onClick={() => void handleRemove(r.id)}
                className="shrink-0 p-1 rounded text-on-surface-variant hover:text-destructive transition-colors"
                aria-label="Remove resource"
              >
                <MaterialIcon name="delete" size={16} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-on-surface-variant">
          No downloadable resources yet. Upload PDFs, slides, or study guides.
        </p>
      )}

      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-[140px] flex-1">
          <label className="form-label text-xs">Title</label>
          <input
            className="form-input-dark"
            value={title}
            disabled={disabled || uploading}
            placeholder="Resource title"
            onChange={(e) => {
              onDirty?.();
              setTitle(e.target.value);
            }}
          />
        </div>
        <label
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-outline-variant text-sm text-on-surface-variant transition-colors ${
            uploading ? 'opacity-70 pointer-events-none' : 'hover:border-primary hover:text-primary cursor-pointer'
          }`}
        >
          {uploading ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <MaterialIcon name="upload_file" size={18} />
          )}
          {uploading ? 'Uploading…' : 'Choose file'}
          <input
            type="file"
            className="hidden"
            disabled={disabled || uploading}
            onChange={(e) => {
              onDirty?.();
              const file = e.target.files?.[0] ?? null;
              void handleUpload(file);
              e.target.value = '';
            }}
          />
        </label>
      </div>

      {message && <p className="text-xs text-primary">{message}</p>}
      {(saveError || error) && (
        <p className="text-xs text-destructive">{saveError || error}</p>
      )}
    </div>
  );
}
