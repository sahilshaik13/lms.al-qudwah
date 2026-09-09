'use client';

import Link from 'next/link';
import { ActionButton } from '@/components/lms/action-button';
import { MaterialIcon } from '@/components/lms/material-icon';
import { StitchSelect } from '@/components/lms/stitch-select';
import { COURSE_CATEGORIES } from '@/lib/course-categories';
import { cn } from '@/lib/utils';

export { COURSE_CATEGORIES };

export const COURSE_LEVELS = [
  { value: 'beginner', label: 'Beginner (Foundational)' },
  { value: 'intermediate', label: 'Intermediate' },
  { value: 'advanced', label: 'Advanced (Specialized)' },
] as const;

export type EnrollmentType = 'free' | 'paid';

interface StepDetailsProps {
  title: string;
  description: string;
  category: string;
  level: string;
  enrollmentType: EnrollmentType;
  price: string;
  onTitleChange: (v: string) => void;
  onDescriptionChange: (v: string) => void;
  onCategoryChange: (v: string) => void;
  onLevelChange: (v: string) => void;
  onEnrollmentTypeChange: (v: EnrollmentType) => void;
  onPriceChange: (v: string) => void;
  onCancel: () => void;
  onNext: () => void;
  error?: string;
  loading?: boolean;
}

export function StepDetails({
  title,
  description,
  category,
  level,
  enrollmentType,
  price,
  onTitleChange,
  onDescriptionChange,
  onCategoryChange,
  onLevelChange,
  onEnrollmentTypeChange,
  onPriceChange,
  onCancel,
  onNext,
  error,
  loading = false,
}: StepDetailsProps) {
  return (
    <div className="bg-[#0F0F0F] border border-[#262626] rounded-xl p-padding-card">
      <h3 className="font-text-2xl text-text-2xl text-on-surface mb-6 pb-4 border-b border-outline-variant">
        Step 1: Foundational Details
      </h3>

      {error && (
        <p className="mb-4 font-text-sm text-text-sm text-destructive border border-destructive/30 bg-destructive/10 rounded-lg px-4 py-3">
          {error}
        </p>
      )}

      <div className="flex flex-col gap-stack-md">
        <div className="form-field">
          <label className="form-label" htmlFor="courseTitle">
            Course Title (English & Arabic)
          </label>
          <input
            id="courseTitle"
            type="text"
            className="form-input-dark"
            placeholder="e.g. Foundations of Fiqh | أصول الفقه"
            value={title}
            onChange={(e) => onTitleChange(e.target.value)}
          />
        </div>

        <div className="form-field">
          <label className="form-label" htmlFor="courseDesc">
            Short Description
          </label>
          <textarea
            id="courseDesc"
            className="form-input-dark"
            placeholder="Provide a brief overview of the course objectives..."
            rows={4}
            value={description}
            onChange={(e) => onDescriptionChange(e.target.value)}
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-grid">
          <div className="form-field">
            <label className="form-label" htmlFor="category">
              Academic Category <span className="text-on-surface-variant font-normal">(optional)</span>
            </label>
            <StitchSelect
              id="category"
              value={category}
              onValueChange={onCategoryChange}
              placeholder="Select Category"
              options={COURSE_CATEGORIES}
            />
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="level">
              Difficulty Level
            </label>
            <StitchSelect
              id="level"
              value={level}
              onValueChange={onLevelChange}
              placeholder="Select Level"
              options={COURSE_LEVELS}
            />
          </div>
        </div>

        <div className="form-field pt-2">
          <span className="form-label">Enrollment Type</span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {(
              [
                {
                  value: 'free' as const,
                  title: 'Free Access',
                  icon: 'volunteer_activism',
                  desc: 'Open to all registered students without financial prerequisite.',
                },
                {
                  value: 'paid' as const,
                  title: 'Premium Cohort',
                  icon: 'diamond',
                  desc: 'Requires tuition fee or specific membership tier.',
                },
              ] as const
            ).map((opt) => {
              const selected = enrollmentType === opt.value;
              return (
                <label key={opt.value} className="relative cursor-pointer block h-full">
                  <input
                    type="radio"
                    name="priceType"
                    className="sr-only radio-card-input"
                    checked={selected}
                    onChange={() => onEnrollmentTypeChange(opt.value)}
                  />
                  <div
                    className={cn(
                      'radio-card-panel h-full rounded-lg p-4 transition-all duration-200 flex flex-col',
                      'border border-outline-variant bg-surface-container hover:border-primary/50',
                      selected &&
                        'border-2 border-primary bg-primary/10 shadow-[inset_0_0_0_1px_rgba(126,217,158,0.2)]'
                    )}
                  >
                    <div className="flex items-center justify-between mb-2 gap-3">
                      <span
                        className={cn(
                          'font-text-xl text-text-xl transition-colors',
                          selected ? 'text-primary font-semibold' : 'text-on-surface'
                        )}
                      >
                        {opt.title}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        {selected && (
                          <MaterialIcon
                            name="check_circle"
                            size={20}
                            className="text-primary"
                            filled
                          />
                        )}
                        <MaterialIcon
                          name={opt.icon}
                          size={22}
                          className={cn(
                            'radio-card-icon transition-colors',
                            selected ? 'text-primary' : 'text-on-surface-variant'
                          )}
                        />
                      </div>
                    </div>
                    <p className="font-text-xs text-text-xs text-on-surface-variant mt-auto">{opt.desc}</p>
                  </div>
                </label>
              );
            })}
          </div>
        </div>

        {enrollmentType === 'paid' && (
          <div className="form-field">
            <label className="form-label" htmlFor="price">
              Tuition (USD)
            </label>
            <input
              id="price"
              type="text"
              inputMode="decimal"
              className="form-input-dark"
              placeholder="49.99"
              value={price}
              onChange={(e) => onPriceChange(e.target.value)}
            />
          </div>
        )}

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3 sm:gap-4 pt-6 mt-8 border-t border-outline-variant">
          <ActionButton
            variant="outline"
            onClick={onCancel}
            disabled={loading}
            className="px-6 py-2 rounded-lg font-text-base text-text-base"
          >
            Cancel
          </ActionButton>
          <ActionButton
            loading={loading}
            loadingText="Saving…"
            onClick={onNext}
            className="px-8 py-2 rounded-lg font-text-base text-text-base"
          >
            <>
              Proceed to Curriculum
              <MaterialIcon name="arrow_forward" size={18} />
            </>
          </ActionButton>
        </div>
      </div>
    </div>
  );
}

export function StepDetailsHeader({ mode = 'create' }: { mode?: 'create' | 'edit' }) {
  const isEdit = mode === 'edit';
  return (
    <div className="mb-stack-lg flex flex-col md:flex-row md:items-end justify-between gap-4">
      <div>
        <div className="flex items-center gap-2 text-on-surface-variant mb-2 font-text-sm text-text-sm">
          <MaterialIcon name="arrow_back" size={16} />
          <Link href="/admin/courses" className="hover:text-primary transition-colors">
            Back to Catalogue
          </Link>
        </div>
        <h2 className="font-text-hero text-text-hero text-on-surface">
          {isEdit ? 'Edit Course' : 'Create Course'}
        </h2>
        <p className="font-text-base text-text-base text-on-surface-variant mt-2 max-w-2xl">
          {isEdit
            ? 'Update course details, modules, lessons, timeline segments, and quizzes.'
            : 'Define the foundational details of the new curriculum offering before proceeding to module structure.'}
        </p>
      </div>
    </div>
  );
}
