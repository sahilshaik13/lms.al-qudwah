'use client';

import { useState } from 'react';
import { MaterialIcon } from '@/components/lms/material-icon';
import { LessonNotesEditor } from '@/components/lms/lesson-notes-editor';
import { LessonResourcesEditor } from '@/components/lms/lesson-resources-editor';
import { cn } from '@/lib/utils';

interface LessonLearningExtrasProps {
  courseId: string;
  lessonId: string;
  lessonTitle?: string;
  disabled?: boolean;
  onNotesDirty?: () => void;
  onNotesSaved?: () => void;
  onResourcesDirty?: () => void;
  onResourcesSaved?: () => void;
  notesSaveError?: string;
  resourcesSaveError?: string;
}

type LearningTab = 'notes' | 'resources';

export function LessonLearningExtras({
  courseId,
  lessonId,
  lessonTitle,
  disabled,
  onNotesDirty,
  onNotesSaved,
  onResourcesDirty,
  onResourcesSaved,
  notesSaveError,
  resourcesSaveError,
}: LessonLearningExtrasProps) {
  const [tab, setTab] = useState<LearningTab>('notes');
  const [open, setOpen] = useState(false);

  return (
    <div className="rounded-lg border border-[#262626] bg-surface-container-low/30 overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-surface-container/40 transition-colors"
      >
        <div className="min-w-0">
          <p className="text-sm font-semibold text-on-surface flex items-center gap-2">
            <MaterialIcon name="menu_book" size={18} className="text-primary" />
            Notes &amp; resources
          </p>
          {lessonTitle ? (
            <p className="text-xs text-on-surface-variant truncate mt-0.5">{lessonTitle}</p>
          ) : null}
        </div>
        <MaterialIcon
          name={open ? 'expand_less' : 'expand_more'}
          size={20}
          className="text-on-surface-variant shrink-0"
        />
      </button>

      {open && (
        <div className="border-t border-[#262626] p-4 space-y-4">
          <div className="flex gap-4 border-b border-outline-variant font-text-sm text-sm font-semibold">
            {(['notes', 'resources'] as const).map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setTab(value)}
                className={cn(
                  'pb-2 capitalize transition-colors',
                  tab === value
                    ? 'text-primary border-b-2 border-primary'
                    : 'text-on-surface-variant hover:text-on-surface'
                )}
              >
                {value}
              </button>
            ))}
          </div>

          <div className={tab === 'notes' ? undefined : 'hidden'}>
            <LessonNotesEditor
              courseId={courseId}
              lessonId={lessonId}
              disabled={disabled}
              compact
              onDirty={onNotesDirty}
              onSaved={onNotesSaved}
              saveError={notesSaveError}
            />
          </div>
          <div className={tab === 'resources' ? undefined : 'hidden'}>
            <LessonResourcesEditor
              courseId={courseId}
              lessonId={lessonId}
              disabled={disabled}
              onDirty={onResourcesDirty}
              onSaved={onResourcesSaved}
              saveError={resourcesSaveError}
            />
          </div>
        </div>
      )}
    </div>
  );
}
