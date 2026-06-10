'use client';

import { useCallback, useEffect, useState } from 'react';
import { ActionButton } from '@/components/lms/action-button';
import { MaterialIcon } from '@/components/lms/material-icon';
import { saveLessonNotes } from '@/lib/data-api';
import {
  loadLessonNotes,
  readLessonNotesCacheEntry,
  writeLessonNotesCache,
} from '@/lib/lesson-learning-cache';
import type { LessonNotes } from '@/lib/types';

function normalizeNotesForEditor(data: LessonNotes): LessonNotes {
  return {
    instructor_notes: data.instructor_notes ?? '',
    key_takeaways: data.key_takeaways?.length ? [...data.key_takeaways] : [''],
  };
}

interface LessonNotesEditorProps {
  courseId: string;
  lessonId: string;
  disabled?: boolean;
  compact?: boolean;
  onSaved?: (notes: LessonNotes) => void;
  onDirty?: () => void;
  saveError?: string;
}

export function LessonNotesEditor({
  courseId,
  lessonId,
  disabled,
  compact,
  onSaved,
  onDirty,
  saveError,
}: LessonNotesEditorProps) {
  const [notes, setNotes] = useState<LessonNotes>({ key_takeaways: [] });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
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
        const data = await loadLessonNotes(courseId, lessonId, true);
        setNotes(normalizeNotesForEditor(data));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load notes');
      } finally {
        if (!silent) {
          setLoading(false);
        }
      }
    },
    [courseId, lessonId]
  );

  useEffect(() => {
    const cached = readLessonNotesCacheEntry(courseId, lessonId, true);
    if (cached) {
      setNotes(normalizeNotesForEditor(cached.data));
      setLoading(false);
    } else {
      setLoading(true);
    }

    void load({ silent: Boolean(cached) });
  }, [courseId, lessonId, load]);

  const markDirty = () => onDirty?.();

  const updateTakeaway = (index: number, value: string) => {
    markDirty();
    setNotes((prev) => {
      const next = [...(prev.key_takeaways ?? [])];
      next[index] = value;
      return { ...prev, key_takeaways: next };
    });
  };

  const addTakeaway = () => {
    markDirty();
    setNotes((prev) => ({
      ...prev,
      key_takeaways: [...(prev.key_takeaways ?? []), ''],
    }));
  };

  const removeTakeaway = (index: number) => {
    markDirty();
    setNotes((prev) => {
      const next = (prev.key_takeaways ?? []).filter((_, i) => i !== index);
      return { ...prev, key_takeaways: next.length ? next : [''] };
    });
  };

  const save = async () => {
    setSaving(true);
    setMessage('');
    setError('');
    try {
      const payload: LessonNotes = {
        instructor_notes: notes.instructor_notes?.trim() || null,
        key_takeaways: (notes.key_takeaways ?? []).map((t) => t.trim()).filter(Boolean),
      };
      const saved = await saveLessonNotes(courseId, lessonId, payload);
      writeLessonNotesCache(courseId, lessonId, saved, true);
      writeLessonNotesCache(courseId, lessonId, saved, false);
      const nextNotes = normalizeNotesForEditor(saved);
      setNotes(nextNotes);
      onSaved?.(saved);
      setMessage('Notes saved');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <p className="text-xs text-on-surface-variant">Loading notes…</p>;
  }

  return (
    <div className={compact ? 'space-y-3' : 'space-y-4'}>
      <div className="space-y-2">
        <label className="form-label text-xs">Lesson overview (shown in Overview tab)</label>
        <textarea
          className="form-input-dark min-h-[88px] resize-y"
          value={notes.instructor_notes ?? ''}
          disabled={disabled || saving}
          placeholder="Summarize what students will learn in this lesson…"
          onChange={(e) => {
            markDirty();
            setNotes((prev) => ({ ...prev, instructor_notes: e.target.value }));
          }}
        />
      </div>

      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <MaterialIcon name="lightbulb" size={16} className="text-secondary" />
          <label className="form-label text-xs mb-0">Key takeaways</label>
        </div>
        {(notes.key_takeaways ?? ['']).map((item, index) => (
          <div key={index} className="flex items-center gap-2">
            <input
              className="form-input-dark flex-1"
              value={item}
              disabled={disabled || saving}
              placeholder={`Takeaway ${index + 1}`}
              onChange={(e) => updateTakeaway(index, e.target.value)}
            />
            <button
              type="button"
              disabled={disabled || saving || (notes.key_takeaways?.length ?? 0) <= 1}
              onClick={() => removeTakeaway(index)}
              className="p-1.5 rounded-lg text-on-surface-variant hover:text-destructive hover:bg-surface-container transition-colors disabled:opacity-40"
              aria-label="Remove takeaway"
            >
              <MaterialIcon name="close" size={16} />
            </button>
          </div>
        ))}
        <button
          type="button"
          disabled={disabled || saving}
          onClick={addTakeaway}
          className="text-xs text-primary hover:underline flex items-center gap-1"
        >
          <MaterialIcon name="add" size={14} />
          Add takeaway
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <ActionButton
          disabled={disabled}
          loading={saving}
          loadingText="Saving…"
          onClick={() => void save()}
          className="px-4 py-2 rounded-lg text-sm"
        >
          Save notes
        </ActionButton>
        {message && <span className="text-xs text-primary">{message}</span>}
        {(saveError || error) && (
          <span className="text-xs text-destructive">{saveError || error}</span>
        )}
      </div>
    </div>
  );
}
