'use client';

import type { Dispatch, SetStateAction } from 'react';
import { CourseThumbnailUpload } from '@/components/course-thumbnail-upload';
import { ModuleCurriculumEditor } from '@/components/lms/module-curriculum-editor';
import type {
  CourseCurriculumDraft,
  CurriculumSaveError,
} from '@/lib/curriculum-draft';
import { ActionButton } from '@/components/lms/action-button';
import { MaterialIcon } from '@/components/lms/material-icon';

interface StepCurriculumProps {
  curriculum: CourseCurriculumDraft;
  onCurriculumChange: Dispatch<SetStateAction<CourseCurriculumDraft>>;
  courseId?: string;
  courseTitle?: string;
  thumbnailFile: File | null;
  thumbnailUrl?: string | null;
  onThumbnailChange: (f: File | null) => void;
  onBack: () => void;
  onNext: () => void;
  disabled?: boolean;
  loading?: boolean;
  error?: string;
  saveErrors?: CurriculumSaveError[];
}

export function StepCurriculum({
  curriculum,
  onCurriculumChange,
  courseId,
  courseTitle,
  thumbnailFile,
  thumbnailUrl,
  onThumbnailChange,
  onBack,
  onNext,
  disabled,
  loading,
  error,
  saveErrors,
}: StepCurriculumProps) {
  return (
    <div className="bg-[#0F0F0F] border border-[#262626] rounded-xl p-padding-card">
      <h3 className="font-text-2xl text-text-2xl text-on-surface mb-2 pb-4 border-b border-outline-variant">
        Step 2: Curriculum Structure
      </h3>
      <p className="font-text-sm text-text-sm text-on-surface-variant mb-6">
        Structure: <strong>course title</strong> (step 1) → <strong>module name</strong> →{' '}
        <strong>lesson name</strong> per video. Add timeline segments and a module quiz after
        uploads finish.
      </p>

      {error && (
        <p className="mb-4 font-text-sm text-text-sm text-destructive border border-destructive/30 bg-destructive/10 rounded-lg px-4 py-3">
          {error}
        </p>
      )}

      <div className="bg-[#0F0F0F] border border-[#262626] rounded-xl p-padding-card space-y-stack-md mb-stack-md">
        <h4 className="font-text-xl text-text-xl text-on-surface">Course Thumbnail</h4>
        <div className="[&_label]:form-label [&_input]:form-input-dark [&_.text-muted-foreground]:text-on-surface-variant">
          <CourseThumbnailUpload
            courseTitle={courseTitle}
            thumbnailUrl={thumbnailUrl}
            pendingFile={thumbnailFile}
            onPendingFileChange={onThumbnailChange}
            disabled={disabled || loading}
          />
        </div>
      </div>

      <ModuleCurriculumEditor
        curriculum={curriculum}
        onChange={onCurriculumChange}
        courseId={courseId}
        disabled={disabled}
        uploading={loading}
        saveErrors={saveErrors}
      />

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pt-6 mt-8 border-t border-outline-variant">
        <ActionButton
          variant="outline"
          onClick={onBack}
          disabled={loading}
          className="px-6 py-2 rounded-lg font-text-base text-text-base"
        >
          Back
        </ActionButton>
        <div className="flex flex-col items-stretch sm:items-end gap-2">
          {error && (
            <p className="text-sm text-destructive text-right max-w-md">{error}</p>
          )}
          <ActionButton
            loading={loading}
            loadingText="Saving…"
            onClick={onNext}
            className="px-8 py-2 rounded-lg font-text-base text-text-base"
          >
            <>
              Proceed to Review
              <MaterialIcon name="arrow_forward" size={18} />
            </>
          </ActionButton>
        </div>
      </div>
    </div>
  );
}
