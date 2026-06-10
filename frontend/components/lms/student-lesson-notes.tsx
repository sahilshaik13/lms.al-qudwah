'use client';

import { useCallback, useEffect, useState } from 'react';
import { MaterialIcon } from '@/components/lms/material-icon';
import { Button } from '@/components/ui/button';
import {
  createStudentLessonNote,
  deleteStudentLessonNote,
  getStudentLessonNotes,
  updateStudentLessonNote,
} from '@/lib/data-api';
import type { StudentLessonNote } from '@/lib/types';
import { cn } from '@/lib/utils';

function formatTimestamp(seconds: number | null | undefined): string {
  if (seconds == null) return 'General';
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

interface StudentLessonNotesProps {
  courseId: string;
  lessonId: string;
  pendingTimestamp?: number | null;
  onSeek?: (seconds: number) => void;
  onPendingConsumed?: () => void;
}

export function StudentLessonNotes({
  courseId,
  lessonId,
  pendingTimestamp = null,
  onSeek,
  onPendingConsumed,
}: StudentLessonNotesProps) {
  const [notes, setNotes] = useState<StudentLessonNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [content, setContent] = useState('');
  const [timestamp, setTimestamp] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await getStudentLessonNotes(courseId, lessonId);
      setNotes(rows);
    } catch {
      setNotes([]);
    } finally {
      setLoading(false);
    }
  }, [courseId, lessonId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (pendingTimestamp == null) return;
    setTimestamp(pendingTimestamp);
    setContent('');
    setEditingId(null);
    onPendingConsumed?.();
  }, [pendingTimestamp, onPendingConsumed]);

  const handleSave = async () => {
    const text = content.trim();
    if (!text) return;
    setSaving(true);
    try {
      if (editingId) {
        await updateStudentLessonNote(editingId, { content: text, timestamp_sec: timestamp });
      } else {
        await createStudentLessonNote(courseId, lessonId, {
          content: text,
          timestamp_sec: timestamp,
        });
      }
      setContent('');
      setTimestamp(null);
      setEditingId(null);
      await load();
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (note: StudentLessonNote) => {
    setEditingId(note.id);
    setContent(note.content);
    setTimestamp(note.timestamp_sec ?? null);
  };

  return (
    <div className="space-y-4" data-testid="student-lesson-notes">
      <div className="rounded-xl border border-surface-variant bg-surface-container p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold text-on-surface">Your notes</p>
          <button
            type="button"
            onClick={() => {
              setTimestamp(null);
              setEditingId(null);
              setContent('');
            }}
            className="text-xs text-primary hover:underline"
          >
            General note
          </button>
        </div>
        <p className="text-xs text-on-surface-variant">
          Timestamp: {formatTimestamp(timestamp)}
        </p>
        <textarea
          value={content}
          onChange={(e) => setContent(e.target.value)}
          rows={4}
          placeholder="Write a note for this lesson…"
          className="w-full rounded-lg border border-surface-variant bg-surface-container-low px-3 py-2 text-sm text-on-surface"
        />
        <Button type="button" size="sm" onClick={() => void handleSave()} disabled={saving}>
          {editingId ? 'Update note' : 'Save note'}
        </Button>
      </div>

      {loading ? (
        <p className="text-sm text-on-surface-variant">Loading notes…</p>
      ) : notes.length === 0 ? (
        <p className="text-sm italic text-on-surface-variant">No notes yet.</p>
      ) : (
        <ul className="space-y-2">
          {notes.map((note) => (
            <li
              key={note.id}
              className="rounded-lg border border-surface-variant bg-surface-container-low px-3 py-2"
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <button
                  type="button"
                  disabled={note.timestamp_sec == null || !onSeek}
                  onClick={() => note.timestamp_sec != null && onSeek?.(note.timestamp_sec)}
                  className={cn(
                    'text-xs font-semibold',
                    note.timestamp_sec != null
                      ? 'text-primary hover:underline'
                      : 'text-on-surface-variant'
                  )}
                >
                  {formatTimestamp(note.timestamp_sec)}
                </button>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Edit note"
                    onClick={() => startEdit(note)}
                    className="p-1 text-on-surface-variant hover:text-primary"
                  >
                    <MaterialIcon name="edit" size={16} />
                  </button>
                  <button
                    type="button"
                    aria-label="Delete note"
                    onClick={() => void deleteStudentLessonNote(note.id).then(load)}
                    className="p-1 text-on-surface-variant hover:text-error"
                  >
                    <MaterialIcon name="delete" size={16} />
                  </button>
                </div>
              </div>
              <p className="text-sm text-on-surface whitespace-pre-wrap">{note.content}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
