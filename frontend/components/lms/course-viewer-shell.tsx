'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { searchCourseLessons } from '@/lib/data-api';
import type { LessonSearchResult } from '@/lib/types';
import Link from 'next/link';
import { MaterialIcon } from '@/components/lms/material-icon';
import { BrandLogo } from '@/components/lms/brand-logo';
import { ModuleQuiz } from '@/components/module-quiz';
import { LessonNotesEditor } from '@/components/lms/lesson-notes-editor';
import { StudentLessonNotes } from '@/components/lms/student-lesson-notes';
import { CourseAnnouncementBanner } from '@/components/lms/course-announcement-banner';
import { Button } from '@/components/ui/button';
import { exportCourseNotesPdf } from '@/lib/data-api';
import { LessonResourcesEditor } from '@/components/lms/lesson-resources-editor';
import { formatTimelineTime } from '@/components/lms/lesson-timeline-editor';
import { getLessonChapters } from '@/lib/data-api';
import {
  loadLessonResources,
  readLessonResourcesCacheEntry,
} from '@/lib/lesson-learning-cache';
import type { Course, Lesson, LessonChapter, LessonResource, Progress, Section } from '@/lib/types';
import { cn } from '@/lib/utils';

type ViewerTab = 'overview' | 'resources' | 'notes' | 'quiz';

interface CourseViewerShellProps {
  course: Course;
  courseId: string;
  currentLesson: Lesson;
  currentSection: Section | null;
  onLessonSelect: (lesson: Lesson) => void;
  video: ReactNode;
  mode?: 'student' | 'admin';
  backHref: string;
  backLabel?: string;
  progress?: Progress[];
  onMarkComplete?: () => void;
  markCompleteLabel?: string;
  completeError?: string;
  playbackSeconds?: number;
  onQuizPassed?: () => void;
  headerActions?: ReactNode;
  footer?: ReactNode;
  onLessonContentSaved?: (lessonId: string) => void;
  onChapterSeek?: (lesson: Lesson, startSeconds: number) => void;
  enrollmentId?: string;
  realtimeToken?: string | null;
  /** Opens Notes tab and pre-fills timestamp when set from the video player. */
  noteCaptureTimestamp?: number | null;
  onNoteCaptureConsumed?: () => void;
  onNotesSeek?: (seconds: number) => void;
}

const VIDEO_PLAYER_HEIGHT =
  'h-[320px] sm:h-[420px] md:h-[500px] lg:h-[min(58vh,580px)] xl:h-[min(62vh,640px)]';
const SIDEBAR_HEIGHT =
  'max-h-52 sm:max-h-none sm:min-h-[420px] md:min-h-[500px] lg:min-h-0 lg:h-[min(58vh,580px)] xl:h-[min(62vh,640px)]';

function formatBytes(n: number | null | undefined): string {
  if (!n) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function moduleLabel(section: Section | null, sections: Section[]): string | null {
  if (!section) return null;
  const sectionIndex = sections.findIndex((s) => s.id === section.id);
  if (section.title?.trim()) return section.title;
  return sectionIndex >= 0 ? `Module ${sectionIndex + 1}` : null;
}

function CurriculumSidebar({
  courseId,
  courseTitle,
  sections,
  currentLessonId,
  progress,
  mode,
  completedCount,
  totalLessons,
  onLessonSelect,
  onChapterSeek,
  chaptersByLessonId,
  className,
}: {
  courseId?: string;
  courseTitle: string;
  sections: Section[];
  currentLessonId: string;
  progress: Progress[];
  mode: 'student' | 'admin';
  completedCount: number;
  totalLessons: number;
  onLessonSelect: (lesson: Lesson) => void;
  onChapterSeek?: (lesson: Lesson, startSeconds: number) => void;
  chaptersByLessonId: Record<string, LessonChapter[]>;
  className?: string;
}) {
  const [lessonQuery, setLessonQuery] = useState('');
  const [lessonResults, setLessonResults] = useState<LessonSearchResult[]>([]);
  const [lessonSearching, setLessonSearching] = useState(false);

  const lessonById = useMemo(() => {
    const map = new Map<string, Lesson>();
    for (const section of sections) {
      for (const lesson of section.lessons ?? []) {
        map.set(lesson.id, lesson);
      }
    }
    return map;
  }, [sections]);

  useEffect(() => {
    const term = lessonQuery.trim();
    if (!term || mode !== 'student' || !courseId) {
      setLessonResults([]);
      setLessonSearching(false);
      return;
    }

    setLessonSearching(true);
    const timer = window.setTimeout(() => {
      searchCourseLessons(courseId, term)
        .then(setLessonResults)
        .catch(() => setLessonResults([]))
        .finally(() => setLessonSearching(false));
    }, 300);

    return () => window.clearTimeout(timer);
  }, [courseId, lessonQuery, mode]);

  return (
    <aside
      className={cn(
        'flex flex-col min-h-0 bg-surface-container-low border-surface-variant',
        className
      )}
    >
      <div className="shrink-0 border-b border-surface-variant px-5 py-4">
        <p className="text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant mb-1">
          Curriculum
        </p>
        <h3 className="text-base font-bold text-on-surface line-clamp-2 leading-snug">
          {courseTitle}
        </h3>
        {mode === 'student' && totalLessons > 0 && (
          <div className="mt-3 space-y-2">
            <p className="text-xs text-on-surface-variant">
              {completedCount} / {totalLessons} lessons completed
            </p>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-variant">
              <div
                className="h-full bg-primary transition-all"
                style={{ width: `${(completedCount / totalLessons) * 100}%` }}
              />
            </div>
          </div>
        )}
        {mode === 'student' && courseId && (
          <div className="mt-3 relative">
            <MaterialIcon
              name="search"
              size={16}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-on-surface-variant"
            />
            <input
              type="search"
              value={lessonQuery}
              onChange={(e) => setLessonQuery(e.target.value)}
              placeholder="Search lessons…"
              className="w-full rounded-lg border border-surface-variant bg-surface-container py-2 pl-8 pr-3 text-xs text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-primary"
              data-testid="course-lesson-search"
            />
            {lessonSearching && (
              <p className="mt-1 text-[10px] text-on-surface-variant">Searching…</p>
            )}
            {lessonQuery.trim() && !lessonSearching && lessonResults.length === 0 && (
              <p className="mt-1 text-[10px] text-on-surface-variant">No lessons found</p>
            )}
            {lessonResults.length > 0 && (
              <ul className="mt-2 max-h-36 overflow-y-auto rounded-lg border border-surface-variant bg-surface-container divide-y divide-surface-variant">
                {lessonResults.map((hit) => {
                  const lesson = lessonById.get(hit.lesson_id);
                  if (!lesson) return null;
                  return (
                    <li key={hit.lesson_id}>
                      <button
                        type="button"
                        onClick={() => {
                          onLessonSelect(lesson);
                          setLessonQuery('');
                          setLessonResults([]);
                        }}
                        className="w-full px-3 py-2 text-left hover:bg-surface-container-high transition-colors"
                      >
                        <span className="block text-xs font-medium text-on-surface line-clamp-1">
                          {hit.lesson_title}
                        </span>
                        <span className="block text-[10px] text-on-surface-variant line-clamp-1">
                          {hit.section_title}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-5">
        {sections.map((section, sectionIndex) => {
          const sectionTitle =
            section.title?.trim() || `Module ${sectionIndex + 1}`;
          const lessonCount = section.lessons?.length ?? 0;

          return (
            <div key={section.id} className="space-y-2.5">
              <div className="px-1 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-secondary/15 text-secondary border border-secondary/25">
                    Module {sectionIndex + 1}
                  </span>
                  {section.has_quiz && (
                    <span title="Module quiz" aria-label="Module quiz">
                      <MaterialIcon
                        name="quiz"
                        size={14}
                        className="text-secondary"
                      />
                    </span>
                  )}
                </div>
                <p className="text-sm font-semibold text-on-surface leading-snug">
                  {sectionTitle}
                </p>
                {lessonCount > 0 && (
                  <p className="text-[11px] text-on-surface-variant">
                    {lessonCount} lesson{lessonCount === 1 ? '' : 's'}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                {(section.lessons ?? []).map((lesson, lessonIndex) => {
                  const done = progress.some(
                    (p) => p.lesson_id === lesson.id && p.is_completed
                  );
                  const active = currentLessonId === lesson.id;
                  const lessonChapters =
                    chaptersByLessonId[lesson.id] ?? lesson.chapters ?? [];
                  return (
                    <div key={lesson.id} className="space-y-1">
                      <button
                        type="button"
                        onClick={() => onLessonSelect(lesson)}
                        data-testid={`lesson-item-${lesson.id}`}
                        className={cn(
                          'w-full rounded-xl px-4 py-3 text-left transition-colors flex items-center gap-3',
                          active
                            ? 'border border-primary/50 bg-primary/10 text-primary shadow-sm'
                            : 'border border-surface-variant/60 text-on-surface-variant hover:border-outline-variant hover:text-on-surface hover:bg-surface-container/40'
                        )}
                      >
                        <MaterialIcon
                          name={
                            done
                              ? 'check_circle'
                              : active
                                ? 'play_circle'
                                : 'radio_button_unchecked'
                          }
                          size={18}
                          className={cn('shrink-0', (done || active) && 'text-primary')}
                        />
                        <span className="flex-1 min-w-0">
                          <span className="block text-[10px] uppercase tracking-wide text-on-surface-variant/80 mb-0.5">
                            {lessonIndex + 1}
                          </span>
                          <span className="block text-sm leading-snug truncate">
                            {lesson.title}
                          </span>
                        </span>
                      </button>

                      {lessonChapters.length > 0 && (
                        <ul
                          className="ml-4 mr-1 space-y-0.5 border-l border-surface-variant/70 pl-3"
                          aria-label={`Sections in ${lesson.title}`}
                        >
                          {lessonChapters.map((chapter, chapterIndex) => (
                            <li key={`${lesson.id}-ch-${chapterIndex}`}>
                              <button
                                type="button"
                                onClick={() => {
                                  if (!active) onLessonSelect(lesson);
                                  onChapterSeek?.(lesson, chapter.start_seconds);
                                }}
                                className={cn(
                                  'w-full rounded-lg px-2 py-1.5 text-left text-xs flex items-center gap-2 transition-colors',
                                  active
                                    ? 'text-on-surface-variant hover:bg-surface-container/50 hover:text-on-surface'
                                    : 'text-on-surface-variant/80 hover:text-on-surface hover:bg-surface-container/30'
                                )}
                              >
                                <span className="shrink-0 tabular-nums font-text-mono text-[10px] text-secondary/90">
                                  {formatTimelineTime(chapter.start_seconds)}
                                </span>
                                <span className="truncate leading-snug">{chapter.title}</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
}

export function CourseViewerShell({
  course,
  courseId,
  currentLesson,
  currentSection,
  onLessonSelect,
  video,
  mode = 'student',
  backHref,
  backLabel = 'Back',
  progress = [],
  onMarkComplete,
  markCompleteLabel,
  completeError,
  playbackSeconds = 0,
  onQuizPassed,
  headerActions,
  footer,
  onLessonContentSaved,
  onChapterSeek,
  enrollmentId,
  realtimeToken,
  noteCaptureTimestamp = null,
  onNoteCaptureConsumed,
  onNotesSeek,
}: CourseViewerShellProps) {
  const [activeTab, setActiveTab] = useState<ViewerTab>('overview');
  const [resources, setResources] = useState<LessonResource[]>([]);
  const [resourcesLoading, setResourcesLoading] = useState(false);
  const [chaptersByLessonId, setChaptersByLessonId] = useState<
    Record<string, LessonChapter[]>
  >({});
  const [exportingNotes, setExportingNotes] = useState(false);
  const [exportNotesError, setExportNotesError] = useState('');
  const sections = course.sections ?? [];
  const totalLessons = useMemo(
    () => sections.reduce((n, s) => n + (s.lessons?.length ?? 0), 0),
    [sections]
  );
  const completedCount = progress.filter((p) => p.is_completed).length;
  const isCompleted = progress.some(
    (p) => p.lesson_id === currentLesson.id && p.is_completed
  );

  const overviewText =
    currentLesson.instructor_notes?.trim() ||
    currentLesson.description?.trim() ||
    '';
  const takeaways = currentLesson.key_takeaways ?? [];
  const hasQuiz = Boolean(currentSection?.has_quiz);
  useEffect(() => {
    setActiveTab('overview');
  }, [currentLesson.id]);

  useEffect(() => {
    if (noteCaptureTimestamp != null) {
      setActiveTab('notes');
    }
  }, [noteCaptureTimestamp]);

  useEffect(() => {
    const lessons = sections.flatMap((s) => s.lessons ?? []);
    const initial: Record<string, LessonChapter[]> = {};
    for (const lesson of lessons) {
      if (lesson.chapters?.length) {
        initial[lesson.id] = lesson.chapters;
      }
    }
    setChaptersByLessonId(initial);

    let cancelled = false;
    const withVideo = lessons.filter((l) => l.has_video || l.video_asset_id);
    void Promise.all(
      withVideo.map(async (lesson) => {
        if (initial[lesson.id]?.length) return;
        try {
          const chapters = await getLessonChapters(courseId, lesson.id, mode === 'admin');
          if (!cancelled && chapters.length > 0) {
            setChaptersByLessonId((prev) => ({ ...prev, [lesson.id]: chapters }));
          }
        } catch {
          // Sections optional until video + timeline saved
        }
      })
    );

    return () => {
      cancelled = true;
    };
  }, [courseId, mode, sections]);

  useEffect(() => {
    let cancelled = false;
    const asAdmin = mode === 'admin';
    const cached = readLessonResourcesCacheEntry(courseId, currentLesson.id, asAdmin);
    if (cached) {
      setResources(cached.data);
      setResourcesLoading(false);
    } else {
      setResourcesLoading(true);
    }

    void loadLessonResources(courseId, currentLesson.id, asAdmin)
      .then((rows) => {
        if (!cancelled) setResources(rows);
      })
      .catch(() => {
        if (!cancelled) setResources(cached?.data ?? []);
      })
      .finally(() => {
        if (!cancelled) setResourcesLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [courseId, currentLesson.id, mode]);

  const tabs: { id: ViewerTab; label: string; hidden?: boolean }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'resources', label: 'Resources' },
    { id: 'notes', label: 'Notes' },
    { id: 'quiz', label: 'Quiz', hidden: !hasQuiz },
  ];

  const visibleTabs = tabs.filter((t) => !t.hidden);
  const badge = moduleLabel(currentSection, sections);

  const tabContent = (
    <div className="flex flex-col gap-5 text-base text-on-surface-variant leading-relaxed min-h-[100px] pt-1">
      {activeTab === 'overview' && (
        <>
          {overviewText ? (
            overviewText.split(/\n\n+/).map((para, i) => (
              <p key={i}>{para}</p>
            ))
          ) : (
            <p className="italic">No overview for this lesson yet.</p>
          )}
          {takeaways.length > 0 && (
            <div className="p-3 rounded-lg border border-surface-variant bg-surface-container-highest">
              <h4 className="text-xs text-secondary mb-2 flex items-center gap-2 font-semibold uppercase tracking-wide">
                <MaterialIcon name="lightbulb" size={16} />
                Key Takeaways
              </h4>
              <ul className="list-disc pl-5 space-y-1.5 text-on-surface text-sm">
                {takeaways.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      {activeTab === 'resources' && mode === 'admin' && (
        <LessonResourcesEditor courseId={courseId} lessonId={currentLesson.id} />
      )}

      {activeTab === 'resources' && mode === 'student' && (
        <>
          {resourcesLoading && <p>Loading resources…</p>}
          {!resourcesLoading && resources.length === 0 && (
            <p className="italic">No downloadable resources for this lesson.</p>
          )}
          {!resourcesLoading && resources.length > 0 && (
            <ul className="space-y-2" data-testid="lesson-resources">
              {resources.map((r) => (
                <li key={r.id}>
                  <a
                    href={r.file_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-3 rounded-lg border border-surface-variant bg-surface-container-low px-3 py-2.5 text-sm text-primary hover:border-primary/50 transition-colors"
                  >
                    <MaterialIcon name="download" size={18} className="shrink-0" />
                    <span className="flex-1">{r.title}</span>
                    {r.file_size_bytes ? (
                      <span className="text-xs text-on-surface-variant">
                        {formatBytes(r.file_size_bytes)}
                      </span>
                    ) : null}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {activeTab === 'notes' && mode === 'admin' && (
        <LessonNotesEditor
          courseId={courseId}
          lessonId={currentLesson.id}
          compact
          onSaved={() => onLessonContentSaved?.(currentLesson.id)}
        />
      )}

      {activeTab === 'notes' && mode === 'student' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-on-surface-variant">
              Export all notes for this course as a PDF.
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={exportingNotes}
              onClick={() => {
                setExportNotesError('');
                setExportingNotes(true);
                void exportCourseNotesPdf(courseId)
                  .catch((err) =>
                    setExportNotesError(
                      err instanceof Error ? err.message : 'Export failed'
                    )
                  )
                  .finally(() => setExportingNotes(false));
              }}
            >
              {exportingNotes ? 'Exporting…' : 'Export PDF'}
            </Button>
          </div>
          {exportNotesError ? (
            <p className="text-xs text-error">{exportNotesError}</p>
          ) : null}
          {currentLesson.instructor_notes?.trim() ? (
            <div className="space-y-3">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-on-surface-variant">
                Instructor notes
              </h4>
              {currentLesson.instructor_notes.split(/\n\n+/).map((para, i) => (
                <p key={i} className="text-on-surface">
                  {para}
                </p>
              ))}
            </div>
          ) : null}
          <StudentLessonNotes
            courseId={courseId}
            lessonId={currentLesson.id}
            pendingTimestamp={noteCaptureTimestamp}
            onSeek={onNotesSeek}
            onPendingConsumed={onNoteCaptureConsumed}
          />
        </div>
      )}

      {hasQuiz && currentSection && (
        <div
          className={cn(activeTab !== 'quiz' && 'hidden')}
          aria-hidden={activeTab !== 'quiz'}
        >
          <ModuleQuiz
            courseId={courseId}
            sectionId={currentSection.id}
            moduleTitle={currentSection.title}
            onPassed={onQuizPassed}
            mode={mode}
            progress={progress}
            enrollmentId={enrollmentId}
            realtimeToken={realtimeToken}
          />
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen bg-background text-on-surface flex flex-col">
      <header className="fixed top-0 w-full z-50 bg-surface/90 backdrop-blur-md border-b border-surface-variant flex items-center justify-between h-14 px-4 md:px-6">
        <div className="flex items-center gap-2 min-w-0">
          <Link
            href={backHref}
            className="p-2 rounded-full text-primary hover:bg-surface-container-high transition-colors shrink-0"
            aria-label={backLabel}
          >
            <MaterialIcon name="arrow_back" size={20} />
          </Link>
          <BrandLogo href={mode === 'admin' ? '/admin' : '/dashboard'} className="hidden sm:flex" />
        </div>
        <h1 className="text-xs sm:text-sm font-bold tracking-tight text-primary truncate px-2">
          {course.title}
        </h1>
        <div className="flex items-center gap-2 shrink-0 min-w-[72px] justify-end">
          {headerActions}
        </div>
      </header>

      <div className="flex-1 pt-14 pb-8 px-3 sm:px-5 md:px-6 lg:px-8 overflow-y-auto">
        <div className="w-full max-w-[100rem] mx-auto space-y-8">
          {mode === 'student' ? <CourseAnnouncementBanner courseId={courseId} /> : null}
          <div className="rounded-2xl border border-surface-variant bg-surface-container-low overflow-hidden">
            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_17rem] xl:grid-cols-[minmax(0,1fr)_18rem] lg:items-stretch">
              <div
                className={cn(
                  'relative min-w-0 bg-surface-container-highest',
                  VIDEO_PLAYER_HEIGHT
                )}
              >
                {video}
              </div>

              <CurriculumSidebar
                courseId={courseId}
                courseTitle={course.title}
                sections={sections}
                currentLessonId={currentLesson.id}
                progress={progress}
                mode={mode}
                completedCount={completedCount}
                totalLessons={totalLessons}
                onLessonSelect={onLessonSelect}
                onChapterSeek={onChapterSeek}
                chaptersByLessonId={chaptersByLessonId}
                className={cn(
                  'w-full border-t lg:border-t-0 lg:border-l self-stretch',
                  SIDEBAR_HEIGHT
                )}
              />
            </div>

            <div className="border-t border-surface-variant px-5 py-5 md:px-7 md:py-6 space-y-5">
              <div className="flex flex-col gap-1.5">
                {badge && (
                  <span className="w-fit px-2 py-0.5 bg-secondary/10 text-secondary border border-secondary/20 rounded text-[10px] uppercase tracking-wider font-semibold">
                    {badge}
                  </span>
                )}
                <h2 className="text-base sm:text-lg font-semibold text-on-surface leading-snug">
                  {currentLesson.title}
                </h2>
              </div>

              {mode === 'student' && onMarkComplete && (
                <div className="flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={onMarkComplete}
                    data-testid="mark-complete-button"
                    className={cn(
                      'px-5 py-2 rounded-lg text-sm font-semibold transition-colors',
                      isCompleted
                        ? 'bg-primary/20 text-primary border border-primary/40'
                        : 'bg-primary text-on-primary hover:bg-primary-fixed-dim'
                    )}
                  >
                    {markCompleteLabel ?? (isCompleted ? '✓ Completed' : 'Mark complete')}
                  </button>
                  <span className="text-sm text-on-surface-variant">
                    {completedCount} of {totalLessons} lessons completed
                  </span>
                </div>
              )}
              {completeError && (
                <p className="text-sm text-destructive">{completeError}</p>
              )}

              <div className="border-b border-surface-variant flex gap-8 overflow-x-auto no-scrollbar text-base font-semibold">
                {visibleTabs.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={cn(
                      'pb-3 whitespace-nowrap transition-colors',
                      activeTab === tab.id
                        ? 'text-primary border-b-2 border-primary -mb-px'
                        : 'text-on-surface-variant hover:text-on-surface'
                    )}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {tabContent}
            </div>
          </div>

          {footer && <div>{footer}</div>}
        </div>
      </div>
    </div>
  );
}
