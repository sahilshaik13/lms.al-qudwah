'use client';

import { useEffect, useMemo, useState } from 'react';
import { MaterialIcon } from '@/components/lms/material-icon';
import type { LessonChapter } from '@/lib/types';
import { cn } from '@/lib/utils';

function formatTime(seconds: number): string {
  const t = Math.max(0, Math.floor(seconds));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

function secondsToParts(total: number): { h: number; m: number; s: number } {
  const t = Math.max(0, Math.floor(total));
  return {
    h: Math.floor(t / 3600),
    m: Math.floor((t % 3600) / 60),
    s: t % 60,
  };
}

function partsToSeconds(h: number, m: number, s: number): number {
  return h * 3600 + m * 60 + s;
}

function parseTimePart(raw: string, max?: number): number | null {
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n < 0 || !Number.isInteger(n)) return null;
  if (max != null) return Math.min(n, max);
  return n;
}

interface DurationTimeFieldsProps {
  valueSeconds: number | null;
  onCommit: (seconds: number | null) => void;
  minSeconds?: number;
  maxSeconds: number;
  disabled?: boolean;
  readOnly?: boolean;
  allowEmpty?: boolean;
  variant?: 'compact' | 'form';
  showHours?: boolean;
}

export function DurationTimeFields({
  valueSeconds,
  onCommit,
  minSeconds = 0,
  maxSeconds,
  disabled,
  readOnly,
  allowEmpty = false,
  variant = 'compact',
  showHours,
}: DurationTimeFieldsProps) {
  const includeHours = showHours ?? maxSeconds >= 3600;
  const committed = valueSeconds != null ? secondsToParts(valueSeconds) : null;
  const [h, setH] = useState(committed ? String(committed.h) : '');
  const [m, setM] = useState(committed ? String(committed.m) : '');
  const [s, setS] = useState(committed ? String(committed.s) : '');

  useEffect(() => {
    if (valueSeconds == null) {
      setH('');
      setM('');
      setS('');
      return;
    }
    const parts = secondsToParts(valueSeconds);
    setH(String(parts.h));
    setM(String(parts.m));
    setS(String(parts.s));
  }, [valueSeconds]);

  const commit = () => {
    if (readOnly || disabled) return;

    if (allowEmpty && h.trim() === '' && m.trim() === '' && s.trim() === '') {
      onCommit(null);
      return;
    }

    const ph = parseTimePart(h) ?? 0;
    const pm = parseTimePart(m, 59) ?? 0;
    const ps = parseTimePart(s, 59) ?? 0;
    let total = partsToSeconds(ph, pm, ps);
    total = Math.min(maxSeconds, Math.max(minSeconds, total));

    const clamped = secondsToParts(total);
    setH(String(clamped.h));
    setM(String(clamped.m));
    setS(String(clamped.s));
    onCommit(total);
  };

  const inputClass = cn(
    'form-input-dark tabular-nums text-center leading-none',
    variant === 'form'
      ? 'h-9 w-12 text-sm rounded-md'
      : 'rounded-sm px-0 py-0 h-5 w-5 min-w-[1.25rem] text-[10px]',
    readOnly && 'opacity-70 cursor-default'
  );
  const sepClass =
    variant === 'form'
      ? 'text-sm text-on-surface-variant font-text-mono'
      : 'text-[9px] text-on-surface-variant font-text-mono leading-none';

  return (
    <div className={cn('inline-flex items-center', variant === 'form' ? 'gap-1' : 'gap-px')}>
      {includeHours && (
        <>
          <input
            type="text"
            inputMode="numeric"
            title="Hours"
            aria-label="Hours"
            className={inputClass}
            value={h}
            readOnly={readOnly}
            disabled={disabled}
            placeholder="0"
            onChange={(e) => setH(e.target.value.replace(/[^\d]/g, ''))}
            onBlur={commit}
            onKeyDown={(e) => e.key === 'Enter' && commit()}
          />
          <span className={sepClass}>:</span>
        </>
      )}
      <input
        type="text"
        inputMode="numeric"
        title="Minutes"
        aria-label="Minutes"
        className={inputClass}
        value={m}
        readOnly={readOnly}
        disabled={disabled}
        placeholder="0"
        onChange={(e) => setM(e.target.value.replace(/[^\d]/g, ''))}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
      />
      <span className={sepClass}>:</span>
      <input
        type="text"
        inputMode="numeric"
        title="Seconds"
        aria-label="Seconds"
        className={inputClass}
        value={s}
        readOnly={readOnly}
        disabled={disabled}
        placeholder="0"
        onChange={(e) => setS(e.target.value.replace(/[^\d]/g, ''))}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
      />
    </div>
  );
}

function emptySection(index: number, startSeconds: number): LessonChapter {
  return {
    title: `Section ${index + 1}`,
    start_seconds: startSeconds,
    end_seconds: null,
  };
}

function rechainStarts(sections: LessonChapter[]): LessonChapter[] {
  return sections.map((sec, i) => {
    if (i === 0) return sec;
    const prevEnd = sections[i - 1].end_seconds;
    return { ...sec, start_seconds: prevEnd ?? sec.start_seconds };
  });
}

function applyEndChange(
  sections: LessonChapter[],
  index: number,
  endSeconds: number | null,
  duration: number
): LessonChapter[] {
  let next = [...sections];
  next[index] = { ...next[index], end_seconds: endSeconds };
  next = rechainStarts(next);

  if (endSeconds == null) {
    return next.slice(0, index + 1);
  }

  const clamped = Math.min(Math.max(endSeconds, next[index].start_seconds + 1), duration);
  next[index] = { ...next[index], end_seconds: clamped };

  if (clamped >= duration) {
    return rechainStarts(next.slice(0, index + 1));
  }

  next = next.slice(0, index + 1);
  next.push(emptySection(next.length, clamped));
  return rechainStarts(next);
}

interface LessonTimelineEditorProps {
  durationSeconds: number;
  chapters: LessonChapter[];
  onChaptersChange: (chapters: LessonChapter[]) => void;
  disabled?: boolean;
  markerMode?: boolean;
  markerSeconds?: number | null;
  onMarkerPick?: (seconds: number) => void;
  markerLabel?: string;
}

export function LessonTimelineEditor({
  durationSeconds,
  chapters,
  onChaptersChange,
  disabled,
  markerMode = false,
  markerSeconds = null,
  onMarkerPick,
  markerLabel = 'Quiz unlock',
}: LessonTimelineEditorProps) {
  const duration = Math.max(durationSeconds, 1);
  const [draftChapters, setDraftChapters] = useState(chapters);

  useEffect(() => {
    setDraftChapters((prev) => {
      if (
        prev.length === chapters.length &&
        prev.every(
          (ch, i) =>
            ch.title === chapters[i]?.title &&
            ch.start_seconds === chapters[i]?.start_seconds &&
            ch.end_seconds === chapters[i]?.end_seconds
        )
      ) {
        return prev;
      }
      return chapters;
    });
  }, [chapters]);

  const pushChapters = (next: LessonChapter[]) => {
    setDraftChapters(next);
    onChaptersChange(next);
  };

  const seekRatio = (sec: number) => Math.min(100, Math.max(0, (sec / duration) * 100));

  const sections = useMemo(() => {
    if (markerMode) return draftChapters;
    if (draftChapters.length === 0) return [];
    return rechainStarts(draftChapters);
  }, [draftChapters, markerMode]);

  const coveredSeconds = useMemo(() => {
    if (!sections.length) return 0;
    const last = sections[sections.length - 1];
    return last.end_seconds ?? sections.reduce((max, s) => Math.max(max, s.start_seconds), 0);
  }, [sections]);

  const isComplete = coveredSeconds >= duration;

  const handleTimelineClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (disabled || !markerMode) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientX - rect.left) / rect.width;
    const seconds = Math.floor(ratio * duration);
    onMarkerPick?.(seconds);
  };

  const updateTitle = (index: number, title: string) => {
    const next = [...sections];
    next[index] = { ...next[index], title };
    pushChapters(next);
  };

  const updateEnd = (index: number, endSeconds: number | null) => {
    pushChapters(applyEndChange(sections, index, endSeconds, duration));
  };

  const updateStart = (index: number, startSeconds: number) => {
    const next = [...sections];
    next[index] = { ...next[index], start_seconds: startSeconds };
    pushChapters(rechainStarts(next));
  };

  const removeSection = (index: number) => {
    if (index === 0 && sections.length === 1) {
      pushChapters([emptySection(0, 0)]);
      return;
    }
    const next = rechainStarts(sections.filter((_, i) => i !== index));
    pushChapters(next.length ? next : [emptySection(0, 0)]);
  };

  if (durationSeconds <= 0) {
    return (
      <p className="text-xs text-on-surface-variant rounded-lg border border-dashed border-outline-variant px-3 py-2">
        Timeline available once video duration is detected (usually when encoding finishes).
      </p>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-on-surface">
          <MaterialIcon name="timeline" size={16} className="text-primary" />
          <span className="text-xs font-semibold">
            {markerMode ? 'Pick quiz unlock time' : 'Video sections'}
          </span>
        </div>
        {!markerMode && (
          <span
            className={cn(
              'text-[10px]',
              isComplete ? 'text-primary' : 'text-on-surface-variant'
            )}
          >
            {isComplete ? 'Filled' : `${formatTime(coveredSeconds)} / ${formatTime(duration)}`}
          </span>
        )}
        {markerMode && (
          <span className="text-[10px] text-on-surface-variant">Click bar to set unlock</span>
        )}
      </div>

      <div
        role="presentation"
        onClick={handleTimelineClick}
        className={cn(
          'relative h-8 rounded border border-outline-variant bg-surface-container overflow-hidden',
          markerMode && !disabled && 'cursor-crosshair',
          disabled && 'opacity-60 pointer-events-none'
        )}
      >
        <div className="absolute inset-y-0 left-0 bg-primary/10" style={{ width: '100%' }} />
        {!markerMode &&
          sections.map((ch, i) => {
            const end = ch.end_seconds ?? ch.start_seconds;
            const widthSec = Math.max(0, end - ch.start_seconds);
            return (
              <div
                key={`${ch.title}-${i}`}
                className="absolute top-1 bottom-1 bg-primary/35 border border-primary/60 rounded-sm"
                style={{
                  left: `${seekRatio(ch.start_seconds)}%`,
                  width: `${Math.max(widthSec > 0 ? 2 : 0, seekRatio(widthSec))}%`,
                }}
                title={ch.title}
              />
            );
          })}
        {markerMode && markerSeconds != null && (
          <>
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-amber-400 z-10"
              style={{ left: `${seekRatio(markerSeconds)}%` }}
            />
            <div
              className="absolute -top-0.5 z-20 -translate-x-1/2 rounded bg-amber-500/90 px-1.5 py-0.5 text-[10px] font-medium text-black"
              style={{ left: `${seekRatio(markerSeconds)}%` }}
            >
              {markerLabel} {formatTime(markerSeconds)}
            </div>
          </>
        )}
        <div className="absolute bottom-0 left-1.5 text-[9px] text-on-surface-variant">0:00</div>
        <div className="absolute bottom-0 right-1.5 text-[9px] text-on-surface-variant">
          {formatTime(duration)}
        </div>
      </div>

      {!markerMode && sections.length === 0 && (
        <button
          type="button"
          disabled={disabled}
          onClick={() => pushChapters([emptySection(0, 0)])}
          className="w-full rounded-lg border border-dashed border-outline-variant px-3 py-2 text-xs text-primary hover:border-primary hover:bg-primary/5 transition-colors"
        >
          Add first video section
        </button>
      )}

      {!markerMode && sections.length > 0 && (
        <div className="space-y-1.5">
          <div className="overflow-x-auto rounded border border-outline-variant/60">
            <table className="w-full min-w-[28rem] border-collapse text-xs">
              <thead>
                <tr className="border-b border-outline-variant/60 bg-surface-container-low/50 text-[10px] uppercase tracking-wide text-on-surface-variant">
                  <th className="w-8 px-1.5 py-1 text-center font-medium">#</th>
                  <th className="px-1.5 py-1 text-left font-medium min-w-[7rem]">Name</th>
                  <th className="px-1.5 py-1 text-center font-medium whitespace-nowrap">
                    Start <span className="normal-case font-normal">h:m:s</span>
                  </th>
                  <th className="px-1.5 py-1 text-center font-medium whitespace-nowrap">
                    End <span className="normal-case font-normal">h:m:s</span>
                  </th>
                  <th className="w-7 px-1 py-1" aria-hidden />
                </tr>
              </thead>
              <tbody>
                {sections.map((ch, i) => {
                  const isLast = i === sections.length - 1;
                  const startLocked = i > 0;
                  const canRemove = sections.length > 1 || ch.end_seconds != null;

                  return (
                    <tr
                      key={i}
                      className="border-b border-outline-variant/40 last:border-b-0 hover:bg-surface-container-low/30"
                    >
                      <td className="px-1.5 py-1 text-center text-[10px] font-medium text-primary tabular-nums">
                        {i + 1}
                      </td>
                      <td className="px-1.5 py-1">
                        <input
                          className="form-input-dark h-6 w-full min-w-0 px-1.5 py-0 text-[11px]"
                          placeholder="Section name"
                          value={ch.title}
                          disabled={disabled}
                          onChange={(e) => updateTitle(i, e.target.value)}
                        />
                      </td>
                      <td className="px-1.5 py-1 text-center">
                        <DurationTimeFields
                          valueSeconds={ch.start_seconds}
                          minSeconds={i > 0 ? sections[i - 1].end_seconds ?? 0 : 0}
                          maxSeconds={
                            ch.end_seconds != null
                              ? Math.max(ch.start_seconds, ch.end_seconds - 1)
                              : duration - 1
                          }
                          readOnly={startLocked}
                          disabled={disabled}
                          onCommit={(seconds) => {
                            if (seconds == null || startLocked) return;
                            updateStart(i, seconds);
                          }}
                        />
                      </td>
                      <td className="px-1.5 py-1 text-center">
                        <DurationTimeFields
                          valueSeconds={ch.end_seconds ?? null}
                          minSeconds={ch.start_seconds + 1}
                          maxSeconds={duration}
                          allowEmpty
                          disabled={disabled}
                          onCommit={(seconds) => updateEnd(i, seconds)}
                        />
                        {isLast && !isComplete && (
                          <span className="sr-only">End time required</span>
                        )}
                      </td>
                      <td className="px-1 py-1 text-center">
                        {canRemove ? (
                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() => removeSection(i)}
                            className="inline-flex h-6 w-6 items-center justify-center rounded text-on-surface-variant hover:bg-destructive/10 hover:text-destructive"
                            title="Remove section"
                          >
                            <MaterialIcon name="delete" size={14} />
                          </button>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {isComplete ? (
            <p className="text-[10px] text-primary flex items-center gap-1">
              <MaterialIcon name="check_circle" size={12} />
              Timeline complete ({formatTime(duration)})
            </p>
          ) : (
            <p className="text-[10px] text-on-surface-variant">
              Set each end time — next row appears until {formatTime(duration)} is covered.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export { formatTime as formatTimelineTime };
