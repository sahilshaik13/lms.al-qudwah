'use client';

import { useEffect, useMemo } from 'react';
import { ActionButton } from '@/components/lms/action-button';
import { MaterialIcon } from '@/components/lms/material-icon';
import {
  countCurriculumLessons,
  totalCurriculumDuration,
  type CourseCurriculumDraft,
} from '@/lib/curriculum-draft';
import { formatPriceDisplay, isFreePrice, parsePriceForApi } from '@/lib/price';
import { STITCH_IMAGES } from '@/lib/stitch-assets';
import { COURSE_CATEGORIES, COURSE_LEVELS } from './step-details';

interface StepReviewProps {
  title: string;
  description: string;
  category: string;
  level: string;
  price: string;
  enrollmentType: 'free' | 'paid';
  thumbnailFile: File | null;
  thumbnailUrl?: string | null;
  curriculum: CourseCurriculumDraft;
  publishImmediately: boolean;
  onPublishImmediatelyChange: (v: boolean) => void;
  showOnWebsite: boolean;
  onShowOnWebsiteChange: (v: boolean) => void;
  onBack: () => void;
  onSubmit: () => void;
  loading?: boolean;
  error?: string;
  submitLabel?: string;
}

function formatTotalDuration(seconds: number): string {
  if (seconds <= 0) return '—';
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m} min`;
}

export function StepReview({
  title,
  description,
  category,
  level,
  price,
  enrollmentType,
  thumbnailFile,
  thumbnailUrl,
  curriculum,
  publishImmediately,
  onPublishImmediatelyChange,
  showOnWebsite,
  onShowOnWebsiteChange,
  onBack,
  onSubmit,
  loading = false,
  error,
  submitLabel = 'Publish Course',
}: StepReviewProps) {
  const thumbPreview = useMemo(
    () => (thumbnailFile ? URL.createObjectURL(thumbnailFile) : thumbnailUrl ?? null),
    [thumbnailFile, thumbnailUrl]
  );

  useEffect(() => {
    if (!thumbnailFile || !thumbPreview) return;
    return () => URL.revokeObjectURL(thumbPreview);
  }, [thumbnailFile, thumbPreview]);

  const lessonCount = countCurriculumLessons(curriculum);
  const totalSeconds = totalCurriculumDuration(curriculum);
  const moduleCount = curriculum.modules.filter((m) =>
    m.lessons.some((l) => l.video_asset_id)
  ).length;

  const parsedPrice = parsePriceForApi(enrollmentType === 'paid' ? price : '');
  const priceLabel = isFreePrice(parsedPrice)
    ? 'Free'
    : `$${formatPriceDisplay(parsedPrice ?? 0)}`;

  const categoryLabel = category
    ? COURSE_CATEGORIES.find((c) => c.value === category)?.label
    : undefined;
  const levelLabel = COURSE_LEVELS.find((l) => l.value === level)?.label ?? level;

  return (
    <div
      className="bg-[#0F0F0F] border border-[#262626] rounded-xl p-padding-card relative"
      aria-busy={loading}
    >
      <h3 className="font-text-2xl text-text-2xl text-on-surface mb-6 pb-4 border-b border-outline-variant">
        Step 3: Final Review
      </h3>

      {error && (
        <p className="mb-4 font-text-sm text-text-sm text-destructive border border-destructive/30 bg-destructive/10 rounded-lg px-4 py-3">
          {error}
        </p>
      )}

      <div className="glass-panel-create border border-[#262626] rounded-xl overflow-hidden flex flex-col relative mb-stack-lg">
        <div className="absolute inset-0 bg-gradient-to-br from-primary/5 to-transparent pointer-events-none" />
        <div className="h-40 w-full relative overflow-hidden bg-surface-container-high border-b border-[#262626]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={thumbPreview ?? STITCH_IMAGES.coursePlaceholder1}
            alt="Course preview"
            className="w-full h-full object-cover opacity-80"
          />
          <div className="absolute top-3 left-3 bg-surface/80 backdrop-blur-sm border border-[#262626] px-2 py-1 rounded font-text-mono text-text-mono text-primary flex items-center gap-1">
            <MaterialIcon name="videocam" size={14} />
            PREVIEW
          </div>
        </div>
        <div className="p-padding-card flex flex-col gap-4 relative z-10">
          <div className="flex justify-between items-start gap-4">
            <h3 className="min-w-0 flex-1 truncate font-text-xl text-text-xl text-on-surface leading-tight">
              {title}
            </h3>
            <span className="shrink-0 font-text-mono text-text-mono bg-secondary-container/20 text-secondary border border-secondary/30 px-3 py-1 rounded-full whitespace-nowrap">
              {priceLabel}
            </span>
          </div>
          <p className="font-text-sm text-text-sm text-on-surface-variant line-clamp-3">
            {description || 'No description provided.'}
          </p>
          <div className="flex flex-wrap gap-2 font-text-xs text-text-xs text-on-surface-variant">
            {categoryLabel && <span className="px-2 py-1 rounded border border-outline-variant">{categoryLabel}</span>}
            {levelLabel && <span className="px-2 py-1 rounded border border-outline-variant">{levelLabel}</span>}
            <span className="px-2 py-1 rounded border border-outline-variant">
              {moduleCount} module{moduleCount === 1 ? '' : 's'}
            </span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 mb-stack-lg">
        <div className="bg-surface-container-low border border-[#262626] rounded-lg p-4 flex flex-col gap-2 items-center text-center">
          <div className="w-10 h-10 rounded-full bg-surface-container border border-outline-variant flex items-center justify-center text-primary">
            <MaterialIcon name="play_lesson" size={22} />
          </div>
          <span className="font-text-xl text-text-xl text-on-surface font-bold">{lessonCount}</span>
          <span className="font-text-xs text-text-xs text-on-surface-variant uppercase tracking-wider">
            Lessons
          </span>
        </div>
        <div className="bg-surface-container-low border border-[#262626] rounded-lg p-4 flex flex-col gap-2 items-center text-center">
          <div className="w-10 h-10 rounded-full bg-surface-container border border-outline-variant flex items-center justify-center text-secondary">
            <MaterialIcon name="view_module" size={22} />
          </div>
          <span className="font-text-xl text-text-xl text-on-surface font-bold">{moduleCount}</span>
          <span className="font-text-xs text-text-xs text-on-surface-variant uppercase tracking-wider">
            Module{moduleCount === 1 ? '' : 's'}
          </span>
        </div>
        <div className="col-span-2 bg-surface-container-low border border-[#262626] rounded-lg p-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <MaterialIcon name="schedule" className="text-outline" size={22} />
            <span className="font-text-sm text-text-sm text-on-surface-variant">Total Duration</span>
          </div>
          <span className="font-text-base text-text-base text-on-surface font-semibold">
            {formatTotalDuration(totalSeconds)}
          </span>
        </div>
      </div>

      <fieldset
        disabled={loading}
        className="border-t border-[#262626] pt-stack-md flex flex-col gap-stack-sm disabled:opacity-60"
      >
        <h4 className="font-text-sm text-text-sm text-on-surface font-semibold">Visibility Status</h4>
        <div className="flex items-center justify-between p-4 bg-surface-container border border-[#262626] rounded-lg">
          <div className="flex flex-col">
            <span className="font-text-base text-text-base text-on-surface">Publish Immediately</span>
            <span className="font-text-xs text-text-xs text-on-surface-variant">Make available to students</span>
          </div>
          <label
            className={`relative inline-flex items-center ${
              loading ? 'cursor-not-allowed' : 'cursor-pointer'
            }`}
          >
            <input
              type="checkbox"
              className="sr-only peer"
              checked={publishImmediately}
              disabled={loading}
              onChange={(e) => onPublishImmediatelyChange(e.target.checked)}
            />
            <div className="w-11 h-6 bg-surface-container-highest rounded-full peer peer-checked:after:translate-x-full peer-disabled:opacity-50 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all border border-[#262626] peer-checked:bg-primary peer-disabled:peer-checked:bg-primary/50" />
          </label>
        </div>
        <div className="flex items-start sm:items-center justify-between gap-4 p-4 bg-surface-container border border-[#262626] rounded-lg">
          <div className="min-w-0 flex flex-col gap-1">
            <span className="font-text-base text-text-base text-on-surface">Show on Website</span>
            <span className="font-text-xs text-text-xs text-on-surface-variant">
              Display this course in the Al-Qudwah website classes section (published courses only)
            </span>
          </div>
          <label
            className={`relative inline-flex shrink-0 items-center ${
              loading ? 'cursor-not-allowed' : 'cursor-pointer'
            }`}
          >
            <input
              type="checkbox"
              className="sr-only peer"
              checked={showOnWebsite}
              disabled={loading}
              onChange={(e) => onShowOnWebsiteChange(e.target.checked)}
            />
            <div className="w-11 h-6 bg-surface-container-highest rounded-full peer peer-checked:after:translate-x-full peer-disabled:opacity-50 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all border border-[#262626] peer-checked:bg-primary peer-disabled:peer-checked:bg-primary/50" />
          </label>
        </div>
      </fieldset>

      <div className="bg-surface-container-highest/50 border border-outline-variant rounded-lg p-4 flex gap-3 items-start mt-4">
        <MaterialIcon name="info" className="text-secondary mt-0.5" size={22} />
        <div className="flex flex-col gap-1">
          <p className="font-text-sm text-text-sm text-on-surface">
            Please review all details before publishing to the catalog.
          </p>
        </div>
      </div>

      <div className="flex justify-between gap-4 pt-6 mt-8 border-t border-outline-variant">
        <ActionButton
          variant="outline"
          onClick={onBack}
          disabled={loading}
          className="px-6 py-2 rounded-lg font-text-base text-text-base"
        >
          Back
        </ActionButton>
        <ActionButton
          loading={loading}
          loadingText="Saving…"
          onClick={onSubmit}
          className="px-8 py-2 rounded-lg font-text-base text-text-base shadow-[0_0_20px_rgba(126,217,158,0.15)]"
        >
          <>
            {submitLabel}
            <MaterialIcon
              name={publishImmediately ? 'workspace_premium' : 'save'}
              size={18}
            />
          </>
        </ActionButton>
      </div>
    </div>
  );
}
