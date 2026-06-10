'use client';

import type { LessonChapter } from '@/lib/types';

interface LessonChaptersProps {
  chapters: LessonChapter[];
  onSeek: (seconds: number) => void;
}

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function LessonChapters({ chapters, onSeek }: LessonChaptersProps) {
  if (!chapters.length) return null;

  return (
    <div className="space-y-2" data-testid="lesson-chapters">
      <h4 className="text-sm font-semibold text-muted-foreground">Chapters</h4>
      <ul className="space-y-1">
        {chapters.map((ch, i) => (
          <li key={`${ch.start_seconds}-${i}`}>
            <button
              type="button"
              onClick={() => onSeek(ch.start_seconds)}
              className="w-full rounded px-2 py-1.5 text-left text-sm hover:bg-muted"
            >
              <span className="text-muted-foreground mr-2">{formatTime(ch.start_seconds)}</span>
              {ch.title}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
