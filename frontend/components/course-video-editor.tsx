'use client';

import { useCallback, useEffect, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import Hls from 'hls.js';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  CheckCircle2,
  Circle,
  GripVertical,
  Loader2,
  Plus,
  RotateCcw,
  Trash2,
  UploadCloud,
  XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Progress } from '@/components/ui/progress';
import { Badge } from '@/components/ui/badge';
import { LessonTimelineEditor } from '@/components/lms/lesson-timeline-editor';
import { LessonLearningExtras } from '@/components/lms/lesson-learning-extras';
import { Course, LessonChapter, LessonVideoStatus, VideoMode } from '@/lib/types';
import { cn } from '@/lib/utils';
import { useBeforeUnload } from '@/hooks/use-before-unload';
import {
  attachLessonVideo,
  createStreamUploadSession,
  getStreamAssetStatus,
  patchLesson,
  syncCourseContent,
  uploadVideoTus,
} from '@/lib/data-api';

function lessonSortableId(lesson: LessonDraft, index: number): string {
  return lesson.id ?? `lesson-draft-${index}`;
}

function SortableLessonShell({
  id,
  disabled,
  children,
}: {
  id: string;
  disabled?: boolean;
  children: (dragHandle: ReactNode) => ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
    disabled,
  });

  const dragHandle = (
    <button
      type="button"
      className="shrink-0 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground cursor-grab active:cursor-grabbing touch-none"
      aria-label="Drag to reorder lesson"
      {...attributes}
      {...listeners}
    >
      <GripVertical className="h-4 w-4" />
    </button>
  );

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        zIndex: isDragging ? 10 : undefined,
      }}
      className={cn(isDragging && 'opacity-80')}
    >
      {children(dragHandle)}
    </div>
  );
}

export interface LessonDraft {
  id?: string;
  title: string;
  video_asset_id?: string;
  video_status?: LessonVideoStatus;
  video_duration_seconds?: number;
  video_max_height?: number;
  playback_hls_url?: string;
  upload_progress?: number;
  upload_filename?: string;
  upload_filesize?: number;
  description?: string;
  order_index: number;
  chapters?: LessonChapter[];
  chapters_dirty?: boolean;
  chapters_saved?: boolean;
  notes_dirty?: boolean;
  notes_saved?: boolean;
  resources_dirty?: boolean;
  resources_saved?: boolean;
}

export interface CourseContentDraft {
  video_mode: VideoMode;
  lessons: LessonDraft[];
}

const EMPTY_LESSON_CHAPTERS: LessonChapter[] = [];

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatDuration(seconds?: number): string {
  if (!seconds || seconds <= 0) return '';
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function combinedProgress(
  status: LessonVideoStatus,
  uploadPercent: number,
  processingTick: number
): number {
  if (status === 'preparing') return 3;
  if (status === 'uploading') return Math.max(5, Math.round(uploadPercent * 0.7));
  if (status === 'uploaded') return 72;
  if (status === 'processing') return Math.min(96, 75 + processingTick * 2);
  if (status === 'ready') return 100;
  return 0;
}

const PROCESSING_MESSAGES = [
  'Upload complete — starting encode…',
  'Generating adaptive quality levels…',
  'Optimizing playback…',
  'Finishing up…',
];

export function lessonCanEditTimeline(lesson: LessonDraft): boolean {
  const status: LessonVideoStatus =
    lesson.video_status ?? (lesson.video_asset_id ? 'ready' : 'pending_upload');
  return (
    Boolean(lesson.video_asset_id) &&
    ['uploaded', 'processing', 'ready'].includes(status)
  );
}

export function emptyLesson(orderIndex = 0): LessonDraft {
  return { title: '', order_index: orderIndex, video_status: 'pending_upload', upload_progress: 0 };
}

export function emptyContentDraft(): CourseContentDraft {
  return {
    video_mode: 'single',
    lessons: [emptyLesson(0)],
  };
}

export function courseToContentDraft(course: Course): CourseContentDraft {
  const section = course.sections?.[0];
  const lessons =
    section?.lessons?.map((lesson, index) => ({
      id: lesson.id,
      title: lesson.title,
      video_asset_id: lesson.video_asset_id ?? undefined,
      video_status: lesson.video_status ?? (lesson.video_asset_id ? 'ready' : 'pending_upload'),
      video_duration_seconds: lesson.video_duration_seconds ?? undefined,
      video_max_height: lesson.video_max_height ?? undefined,
      description: lesson.description,
      order_index: lesson.order_index ?? index,
      upload_progress: lesson.video_status === 'ready' ? 100 : 0,
      upload_filename: undefined,
      upload_filesize: undefined,
    })) ?? [];

  const videoMode: VideoMode =
    course.video_mode ?? (lessons.length > 1 ? 'playlist' : 'single');

  return {
    video_mode: videoMode,
    lessons: lessons.length ? lessons : [emptyLesson(0)],
  };
}

export function validateContentDraft(content: CourseContentDraft): string | null {
  const filled = content.lessons.filter((l) => l.video_asset_id);

  if (!filled.length) {
    return 'Upload at least one video';
  }

  if (content.video_mode === 'single' && filled.length > 1) {
    return 'Single video mode allows only one lesson';
  }

  const processing = filled.find((l) => l.video_status && l.video_status !== 'ready');
  if (processing) {
    return 'Wait until video processing is complete before saving';
  }

  return null;
}

function isUploadActive(status: LessonVideoStatus): boolean {
  return ['preparing', 'uploading', 'uploaded', 'processing'].includes(status);
}

interface UploadPipelineProps {
  status: LessonVideoStatus;
  progress: number;
  filename?: string;
  filesize?: number;
  durationSeconds?: number;
  maxHeight?: number;
  processingTick: number;
  error?: string;
}

function UploadPipeline({
  status,
  progress,
  filename,
  filesize,
  durationSeconds,
  maxHeight,
  processingTick,
  error,
}: UploadPipelineProps) {
  const uploadDone = ['uploaded', 'processing', 'ready'].includes(status);
  const processDone = status === 'ready';
  const processActive = ['uploaded', 'processing'].includes(status);

  const statusMessage = {
    pending_upload: 'Choose a video file to upload',
    preparing: 'Creating upload session…',
    uploading: `Uploading video — ${progress}%`,
    uploaded: 'Upload finished — waiting for encoder…',
    processing: PROCESSING_MESSAGES[processingTick % PROCESSING_MESSAGES.length],
    ready: maxHeight
      ? `Video ready — up to ${maxHeight}p${durationSeconds ? ` · ${formatDuration(durationSeconds)}` : ''}`
      : 'Video ready',
    failed: error || 'Upload failed',
  }[status];

  return (
    <div className="space-y-4 rounded-lg border bg-muted/30 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          {filename && (
            <p className="truncate text-sm font-medium" title={filename}>
              {filename}
            </p>
          )}
          {filesize ? (
            <p className="text-xs text-muted-foreground">{formatFileSize(filesize)}</p>
          ) : null}
        </div>
        <Badge
          variant={
            status === 'ready' ? 'default' : status === 'failed' ? 'destructive' : 'secondary'
          }
        >
          {status === 'ready'
            ? 'Ready'
            : status === 'failed'
              ? 'Failed'
              : isUploadActive(status)
                ? 'In progress'
                : 'Waiting'}
        </Badge>
      </div>

      <div className="grid gap-2 sm:grid-cols-3">
        {[
          { key: 'upload', label: 'Upload', done: uploadDone, active: status === 'uploading' || status === 'preparing' },
          { key: 'process', label: 'Processing', done: processDone, active: processActive },
          { key: 'ready', label: 'Checks complete', done: processDone, active: status === 'ready' },
        ].map((step) => (
          <div key={step.key} className="flex items-center gap-2 text-sm">
            {step.done ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-green-600" />
            ) : step.active ? (
              <Loader2 className="h-4 w-4 shrink-0 animate-spin text-blue-600" />
            ) : (
              <Circle className="h-4 w-4 shrink-0 text-muted-foreground" />
            )}
            <span className={step.active ? 'font-medium' : 'text-muted-foreground'}>
              {step.label}
            </span>
          </div>
        ))}
      </div>

      {isUploadActive(status) || status === 'ready' ? (
        <div className="space-y-1">
          <Progress
            value={combinedProgress(status, progress, processingTick)}
            className="h-2.5"
          />
          <p className="text-xs text-muted-foreground">{statusMessage}</p>
        </div>
      ) : status === 'failed' ? (
        <p className="text-sm text-destructive">{statusMessage}</p>
      ) : null}
    </div>
  );
}

function VideoReadyPreview({
  assetId,
  title,
  filename,
  durationSeconds,
  maxHeight,
  compact = false,
  processing = false,
}: {
  assetId: string;
  title: string;
  filename?: string;
  durationSeconds?: number;
  maxHeight?: number;
  initialPlaybackUrl?: string;
  compact?: boolean;
  processing?: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const urlRetryRef = useRef(0);
  const [playbackUrl, setPlaybackUrl] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [loadingUrl, setLoadingUrl] = useState(true);

  const refreshPlaybackUrl = useCallback(async (): Promise<string | null> => {
    try {
      const status = await getStreamAssetStatus(assetId);
      if (!status) {
        setPlaybackUrl(null);
        setPreviewError('Video not found — try uploading again.');
        return null;
      }
      const url = status.playback_hls_url || null;
      if (url) {
        setPlaybackUrl(url);
        setPreviewError(null);
        return url;
      }
      setPlaybackUrl(null);
      if (!processing) {
        setPreviewError('Preview not ready yet.');
      }
      return null;
    } catch (err) {
      setPlaybackUrl(null);
      setPreviewError(err instanceof Error ? err.message : 'Preview unavailable');
      return null;
    } finally {
      setLoadingUrl(false);
    }
  }, [assetId, processing]);

  useEffect(() => {
    let cancelled = false;
    setLoadingUrl(true);
    urlRetryRef.current = 0;

    const load = async () => {
      if (!cancelled) await refreshPlaybackUrl();
    };
    void load();

    const timer = processing
      ? window.setInterval(() => {
          void refreshPlaybackUrl();
        }, 4000)
      : undefined;

    return () => {
      cancelled = true;
      if (timer) window.clearInterval(timer);
    };
  }, [assetId, processing, refreshPlaybackUrl]);

  const canPlay = !processing && !!playbackUrl;

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !canPlay || !playbackUrl) return;

    hlsRef.current?.destroy();
    hlsRef.current = null;

    const retryPlayback = () => {
      if (urlRetryRef.current >= 3) {
        setPreviewError('Preview failed to load. Refresh the page.');
        return;
      }
      urlRetryRef.current += 1;
      void refreshPlaybackUrl();
    };

    if (Hls.isSupported() && playbackUrl.includes('.m3u8')) {
      const hls = new Hls({ enableWorker: true });
      hlsRef.current = hls;
      hls.loadSource(playbackUrl);
      hls.attachMedia(video);
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal) return;
        const statusCode = data.response?.code;
        const isExpired =
          statusCode === 403 ||
          statusCode === 401 ||
          data.type === Hls.ErrorTypes.NETWORK_ERROR;
        if (isExpired) {
          retryPlayback();
          return;
        }
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          hls.recoverMediaError();
          return;
        }
        setPreviewError('Preview failed to load.');
      });
      return () => {
        hls.destroy();
        if (hlsRef.current === hls) hlsRef.current = null;
      };
    }

    video.src = playbackUrl;
    const onVideoError = () => retryPlayback();
    video.addEventListener('error', onVideoError);
    return () => {
      video.removeEventListener('error', onVideoError);
      video.removeAttribute('src');
      video.load();
    };
  }, [playbackUrl, canPlay, refreshPlaybackUrl]);

  const player = (
    <div
      className={cn(
        'overflow-hidden rounded-lg border bg-black',
        compact && 'h-full min-h-[7.5rem]'
      )}
    >
      <div className={compact ? 'h-full min-h-[7.5rem]' : 'aspect-video'}>
        {processing ? (
          <div className="flex h-full items-center justify-center text-xs text-white/80">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Encoding…
          </div>
        ) : previewError && !playbackUrl ? (
          <div className="flex h-full items-center justify-center px-2 text-center text-xs text-white/80">
            {previewError}
          </div>
        ) : loadingUrl && !playbackUrl ? (
          <div className="flex h-full items-center justify-center text-xs text-white/80">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Loading preview…
          </div>
        ) : canPlay ? (
          <video
            ref={videoRef}
            className="h-full w-full object-contain"
            controls
            playsInline
            preload="metadata"
            aria-label={title || filename || 'Uploaded video preview'}
          />
        ) : (
          <div className="flex h-full items-center justify-center px-2 text-center text-xs text-white/80">
            Preview not ready yet.
          </div>
        )}
      </div>
    </div>
  );

  if (compact) {
    return (
      <div className="flex h-full flex-col gap-1.5">
        <p className="text-xs font-medium text-muted-foreground">Preview</p>
        {player}
        {durationSeconds ? (
          <p className="text-[10px] text-muted-foreground">{formatDuration(durationSeconds)}</p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {player}
      <div className="text-sm">
        <p className="font-medium">{title || filename || 'Uploaded video'}</p>
        <p className="text-xs text-muted-foreground">
          {[
            maxHeight ? `Up to ${maxHeight}p` : null,
            durationSeconds ? formatDuration(durationSeconds) : null,
            `Asset ${assetId.slice(0, 8)}…`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      </div>
    </div>
  );
}

interface LessonVideoRowProps {
  lesson: LessonDraft;
  index: number;
  label: string;
  showDescription: boolean;
  canRemove: boolean;
  courseId?: string;
  getContent: () => CourseContentDraft;
  getModuleSyncPayload?: (
    lessonIndex: number,
    lessonPatch: LessonDraft
  ) => import('@/lib/data-api').CourseContentPayload;
  onPersistedCourse?: (course: import('@/lib/types').Course) => void;
  disabled?: boolean;
  isUploading?: boolean;
  onUpdate: (patch: Partial<LessonDraft>) => void;
  onRemove: () => void;
  onUploadActivity: (active: boolean) => void;
  onPersisted?: () => void;
  showLessonTimeline?: boolean;
  showLessonLearning?: boolean;
  showLessonTitle?: boolean;
  onSaveLessonChapters?: (lesson: LessonDraft) => Promise<void>;
  savingChapters?: boolean;
  chaptersSaveError?: string;
  onLessonNotesDirty?: (lessonId: string) => void;
  onLessonNotesSaved?: (lessonId: string) => void;
  onLessonResourcesDirty?: (lessonId: string) => void;
  onLessonResourcesSaved?: (lessonId: string) => void;
  notesSaveError?: string;
  resourcesSaveError?: string;
  dragHandle?: ReactNode;
}

function LessonVideoRow({
  lesson,
  index,
  label,
  showDescription,
  canRemove,
  courseId,
  getContent,
  getModuleSyncPayload,
  onPersistedCourse,
  disabled,
  isUploading,
  onUpdate,
  onRemove,
  onUploadActivity,
  onPersisted,
  showLessonTimeline,
  showLessonLearning,
  showLessonTitle,
  onSaveLessonChapters,
  savingChapters,
  chaptersSaveError,
  onLessonNotesDirty,
  onLessonNotesSaved,
  onLessonResourcesDirty,
  onLessonResourcesSaved,
  notesSaveError,
  resourcesSaveError,
  dragHandle,
}: LessonVideoRowProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const resumePollAssetRef = useRef<string | null>(null);
  const activeUploadRef = useRef(false);
  const titleSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [uploadError, setUploadError] = useState('');
  const [processingTick, setProcessingTick] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  const [persisted, setPersisted] = useState(false);

  const status = lesson.video_status ?? 'pending_upload';
  const progress = lesson.upload_progress ?? 0;
  const isFileTransferring = status === 'preparing' || status === 'uploading';
  const timelineLocked =
    disabled || isFileTransferring;
  const showPipeline = Boolean(
    lesson.upload_filename ||
      lesson.video_asset_id ||
      isUploadActive(status) ||
      status === 'failed' ||
      status === 'ready'
  );

  const persistToCourse = useCallback(
    async (assetId: string, lessonDraft: LessonDraft) => {
      if (!courseId) return;

      if (lessonDraft.id) {
        await attachLessonVideo(courseId, lessonDraft.id, assetId);
        setPersisted(true);
        onPersisted?.();
        return;
      }

      if (getModuleSyncPayload) {
        const mergedLesson: LessonDraft = { ...lessonDraft, video_asset_id: assetId };
        const updated = await syncCourseContent(
          courseId,
          getModuleSyncPayload(index, mergedLesson)
        );
        onPersistedCourse?.(updated);
        setPersisted(true);
        onPersisted?.();
        return;
      }

      const content = getContent();
      const lessons = content.lessons
        .map((row, rowIndex) => {
          const source =
            rowIndex === index ? { ...row, ...lessonDraft, video_asset_id: assetId } : row;
          return {
            id: source.id,
            title: source.title.trim() || undefined,
            video_asset_id: source.video_asset_id,
            video_status: source.video_status,
            video_duration_seconds: source.video_duration_seconds,
            video_max_height: source.video_max_height,
            description: source.description?.trim() || undefined,
            order_index: rowIndex,
          };
        })
        .filter((row) => row.video_asset_id);

      await syncCourseContent(courseId, {
        video_mode: content.video_mode,
        lessons,
      });

      setPersisted(true);
      onPersisted?.();
    },
    [courseId, getContent, getModuleSyncPayload, onPersistedCourse, index, onPersisted]
  );

  const clearMissingAsset = () => {
    resumePollAssetRef.current = null;
    onUpdate({
      video_asset_id: undefined,
      video_status: 'pending_upload',
      upload_progress: 0,
      upload_filename: undefined,
      upload_filesize: undefined,
    });
  };

  const pollAssetUntilFinal = async (assetId: string) => {
    const maxAttempts = 120;
    let missingStreak = 0;
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      setProcessingTick(attempt);
      const statusData = await getStreamAssetStatus(assetId);
      if (!statusData) {
        missingStreak += 1;
        // The encoder may need a moment to index a brand-new upload.
        if (missingStreak < 6 && attempt < 12) {
          await new Promise((resolve) => window.setTimeout(resolve, 2000));
          continue;
        }
        clearMissingAsset();
        setUploadError('Video not found. Try uploading again.');
        return 'failed';
      }
      missingStreak = 0;
      onUpdate({
        video_status: statusData.status,
        video_duration_seconds: statusData.duration_seconds ?? undefined,
        video_max_height: statusData.max_height ?? undefined,
        playback_hls_url: statusData.playback_hls_url || undefined,
        upload_progress: statusData.status === 'ready' ? 100 : undefined,
      });
      if (statusData.status === 'ready' || statusData.status === 'failed') {
        if (statusData.status === 'failed') {
          setUploadError('This file could not be processed. Try another format or retry.');
        }
        return statusData.status;
      }
      const delay = attempt < 15 ? 2000 : 5000;
      await new Promise((resolve) => window.setTimeout(resolve, delay));
    }
    return 'processing';
  };

  useEffect(() => {
    const assetId = lesson.video_asset_id;
    const lessonStatus = lesson.video_status ?? 'pending_upload';
    if (!assetId) return;
    if (activeUploadRef.current) return;
    if (lessonStatus !== 'processing' && lessonStatus !== 'uploaded') return;
    if (resumePollAssetRef.current === assetId) return;
    resumePollAssetRef.current = assetId;

    let cancelled = false;
    onUploadActivity(true);
    void (async () => {
      try {
        await pollAssetUntilFinal(assetId);
      } finally {
        if (!cancelled) onUploadActivity(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [lesson.video_asset_id, lesson.video_status, onUploadActivity]);

  useEffect(() => {
    if (!lesson.id || !lesson.video_asset_id) return;
    const trimmed = lesson.title.trim();
    if (!trimmed) return;
    if (titleSyncTimerRef.current) clearTimeout(titleSyncTimerRef.current);
    titleSyncTimerRef.current = setTimeout(() => {
      void patchLesson(lesson.id!, { title: trimmed });
    }, 600);
    return () => {
      if (titleSyncTimerRef.current) clearTimeout(titleSyncTimerRef.current);
    };
  }, [lesson.id, lesson.video_asset_id, lesson.title]);

  const handleSelectFile = async (file: File | null) => {
    if (!file) return;

    activeUploadRef.current = true;
    setUploadError('');
    setPersisted(false);
    setProcessingTick(0);
    onUploadActivity(true);

    onUpdate({
      upload_filename: file.name,
      upload_filesize: file.size,
      upload_progress: 0,
      video_status: 'preparing',
      video_asset_id: undefined,
      video_duration_seconds: undefined,
      video_max_height: undefined,
    });

    try {
      const derivedTitle = file.name.replace(/\.[^/.]+$/, '');
      const lessonTitle = lesson.title.trim() || derivedTitle;
      const session = await createStreamUploadSession(file.name, 21600, lessonTitle);
      resumePollAssetRef.current = session.asset_id;
      onUpdate({
        video_asset_id: session.asset_id,
        video_status: 'uploading',
        upload_progress: 0,
      });

      await uploadVideoTus(session, file, (percent) => {
        onUpdate({
          upload_progress: percent,
          video_status: percent >= 100 ? 'uploaded' : 'uploading',
        });
      }, lessonTitle);
      onUpdate({
        video_status: 'processing',
        upload_progress: 100,
        video_asset_id: session.asset_id,
        upload_filename: file.name,
        upload_filesize: file.size,
        title: lessonTitle,
      });

      const draftAfterUpload: LessonDraft = {
        ...lesson,
        upload_filename: file.name,
        upload_filesize: file.size,
        video_asset_id: session.asset_id,
        video_status: 'processing',
        upload_progress: 100,
        title: lessonTitle,
      };

      try {
        await persistToCourse(session.asset_id, draftAfterUpload);
      } catch (persistErr) {
        console.warn('[video] Auto-save to course failed (save manually):', persistErr);
      }

      const finalStatus = await pollAssetUntilFinal(session.asset_id);
      if (finalStatus === 'failed') {
        setUploadError('This file could not be processed. Try another format or retry.');
      }
    } catch (err) {
      onUpdate({ video_status: 'failed', upload_progress: 0 });
      setUploadError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      activeUploadRef.current = false;
      onUploadActivity(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleDrop = (event: React.DragEvent) => {
    event.preventDefault();
    setDragOver(false);
    if (disabled || isUploading || isUploadActive(status)) return;
    const file = event.dataTransfer.files?.[0];
    if (file?.type.startsWith('video/')) {
      void handleSelectFile(file);
    } else {
      setUploadError('Please drop a video file (MP4, WebM, MOV, etc.)');
    }
  };

  return (
    <div className="space-y-3 rounded-md border p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          {dragHandle}
          <span className="text-sm font-medium text-muted-foreground truncate">{label}</span>
        </div>
        {canRemove && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onRemove}
            disabled={disabled || isUploading || isUploadActive(status)}
            aria-label="Remove video"
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        )}
      </div>

      {showLessonTitle && (
        <div className="space-y-2">
          <Label htmlFor={`lesson-title-${index}`}>Lesson name *</Label>
          <input
            id={`lesson-title-${index}`}
            type="text"
            className="form-input-dark w-full"
            placeholder="e.g. Introduction to Tajweed"
            value={lesson.title}
            disabled={disabled || isFileTransferring}
            onChange={(e) => onUpdate({ title: e.target.value })}
          />
          <p className="text-xs text-muted-foreground">
            Shown to students in the course sidebar. You can rename this anytime — even while the
            video is processing.
          </p>
        </div>
      )}

      <div className="space-y-3">
        <Label>Video upload *</Label>

        {!showPipeline && (
          <div
            role="button"
            tabIndex={0}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
            }}
            className={`flex cursor-pointer flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed px-6 py-10 transition-colors ${
              dragOver ? 'border-blue-500 bg-blue-50/50' : 'border-muted-foreground/25 hover:border-blue-400/60'
            } ${disabled || isUploading ? 'pointer-events-none opacity-50' : ''}`}
            onClick={() => fileInputRef.current?.click()}
          >
            <UploadCloud className="h-10 w-10 text-muted-foreground" />
            <div className="text-center">
              <p className="text-sm font-medium">Drag & drop or click to upload</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Upload starts immediately when you select a file (MP4, WebM, MOV)
              </p>
            </div>
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="video/mp4,video/webm,video/quicktime,video/x-m4v,video/*"
          className="hidden"
          onChange={(e) => void handleSelectFile(e.target.files?.[0] ?? null)}
          disabled={disabled || isUploading || isUploadActive(status)}
        />

        {showPipeline ? (
          <div
            className={
              lesson.video_asset_id
                ? 'grid gap-3 sm:grid-cols-[minmax(0,1fr)_min(200px,34%)] sm:items-start'
                : undefined
            }
          >
            <UploadPipeline
              status={status}
              progress={progress}
              filename={lesson.upload_filename}
              filesize={lesson.upload_filesize}
              durationSeconds={lesson.video_duration_seconds}
              maxHeight={lesson.video_max_height}
              processingTick={processingTick}
              error={uploadError}
            />
            {lesson.video_asset_id && (
              <VideoReadyPreview
                assetId={lesson.video_asset_id}
                title={lesson.title}
                filename={lesson.upload_filename}
                durationSeconds={lesson.video_duration_seconds}
                maxHeight={lesson.video_max_height}
                initialPlaybackUrl={lesson.playback_hls_url}
                compact
                processing={status !== 'ready'}
              />
            )}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          {showPipeline && status !== 'uploading' && status !== 'preparing' && status !== 'processing' && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={disabled || isUploading || isUploadActive(status)}
            >
              <UploadCloud className="mr-2 h-4 w-4" />
              Replace video
            </Button>
          )}
          {status === 'failed' && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={disabled || isUploading}
            >
              <RotateCcw className="mr-2 h-4 w-4" />
              Retry
            </Button>
          )}
          {status === 'ready' && (
            <div className="flex items-center gap-1.5 text-sm text-green-700">
              <CheckCircle2 className="h-4 w-4" />
              <span>Ready to publish</span>
            </div>
          )}
          {persisted && courseId && status !== 'failed' && (
            <span className="text-xs text-muted-foreground">Saved to course</span>
          )}
        </div>

        {uploadError && status !== 'failed' && (
          <p className="text-xs text-destructive">{uploadError}</p>
        )}
      </div>

      {showLessonTimeline && lessonCanEditTimeline(lesson) && (
        <div className="space-y-3 rounded-lg border border-[#262626] bg-surface-container-low/30 p-4">
          <LessonTimelineEditor
            durationSeconds={lesson.video_duration_seconds ?? 0}
            chapters={lesson.chapters ?? EMPTY_LESSON_CHAPTERS}
            onChaptersChange={(chapters) =>
              onUpdate({ chapters, chapters_dirty: true, chapters_saved: false })
            }
            disabled={timelineLocked}
          />
          {courseId && lesson.id && onSaveLessonChapters && (
            <div className="space-y-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={disabled || savingChapters}
                loading={savingChapters}
                loadingText="Saving…"
                onClick={() => void onSaveLessonChapters(lesson)}
              >
                Save timeline segments
              </Button>
              {chaptersSaveError && (
                <p className="text-xs text-destructive">{chaptersSaveError}</p>
              )}
            </div>
          )}
        </div>
      )}

      {showLessonLearning && courseId && lesson.id && (
        <LessonLearningExtras
          courseId={courseId}
          lessonId={lesson.id}
          lessonTitle={lesson.title}
          disabled={disabled || isFileTransferring}
          onNotesDirty={() => onLessonNotesDirty?.(lesson.id!)}
          onNotesSaved={() => onLessonNotesSaved?.(lesson.id!)}
          onResourcesDirty={() => onLessonResourcesDirty?.(lesson.id!)}
          onResourcesSaved={() => onLessonResourcesSaved?.(lesson.id!)}
          notesSaveError={notesSaveError}
          resourcesSaveError={resourcesSaveError}
        />
      )}

      {showDescription && (
        <div className="space-y-2">
          <Label htmlFor={`lesson-desc-${index}`}>Description (optional)</Label>
          <Textarea
            id={`lesson-desc-${index}`}
            value={lesson.description ?? ''}
            onChange={(e) => onUpdate({ description: e.target.value })}
            rows={2}
            disabled={disabled || isFileTransferring}
          />
        </div>
      )}
    </div>
  );
}

interface CourseVideoEditorProps {
  value: CourseContentDraft;
  onChange: Dispatch<SetStateAction<CourseContentDraft>>;
  courseId?: string;
  disabled?: boolean;
  uploading?: boolean;
  onUploadingChange?: (uploading: boolean) => void;
  onPersisted?: () => void;
  /** Hide single/playlist toggle — used inside module curriculum builder */
  hideModeSelector?: boolean;
  lessonLabel?: string;
  showLessonTimeline?: boolean;
  showLessonLearning?: boolean;
  showLessonTitle?: boolean;
  onSaveLessonChapters?: (lesson: LessonDraft, index: number) => Promise<void>;
  savingChaptersLessonId?: string | null;
  getChaptersSaveError?: (lessonId: string) => string | undefined;
  getNotesSaveError?: (lessonId: string) => string | undefined;
  getResourcesSaveError?: (lessonId: string) => string | undefined;
  onLessonNotesDirty?: (lessonId: string) => void;
  onLessonNotesSaved?: (lessonId: string) => void;
  onLessonResourcesDirty?: (lessonId: string) => void;
  onLessonResourcesSaved?: (lessonId: string) => void;
  getModuleSyncPayload?: (
    lessonIndex: number,
    lessonPatch: LessonDraft
  ) => import('@/lib/data-api').CourseContentPayload;
  onPersistedCourse?: (course: import('@/lib/types').Course) => void;
  onLessonReorderComplete?: (lessons: LessonDraft[]) => void | Promise<void>;
}

export function CourseVideoEditor({
  value,
  onChange,
  courseId,
  disabled,
  uploading,
  onUploadingChange,
  onPersisted,
  getModuleSyncPayload,
  onPersistedCourse,
  hideModeSelector = false,
  lessonLabel,
  showLessonTimeline = false,
  showLessonLearning = false,
  showLessonTitle = false,
  onSaveLessonChapters,
  savingChaptersLessonId,
  getChaptersSaveError,
  getNotesSaveError,
  getResourcesSaveError,
  onLessonNotesDirty,
  onLessonNotesSaved,
  onLessonResourcesDirty,
  onLessonResourcesSaved,
  onLessonReorderComplete,
}: CourseVideoEditorProps) {
  const activeUploadsRef = useRef(0);
  const contentRef = useRef(value);
  contentRef.current = value;

  const lessonSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const allowLessonReorder = hideModeSelector && value.lessons.length > 1;

  const isVideoTransferring = value.lessons.some(
    (lesson) =>
      lesson.video_status === 'preparing' || lesson.video_status === 'uploading'
  );

  useBeforeUnload(isVideoTransferring);

  const getContent = useCallback(() => contentRef.current, []);

  const setUploadActivity = useCallback(
    (active: boolean) => {
      activeUploadsRef.current = Math.max(
        0,
        activeUploadsRef.current + (active ? 1 : -1)
      );
      onUploadingChange?.(activeUploadsRef.current > 0);
    },
    [onUploadingChange]
  );

  const setMode = (mode: VideoMode) => {
    onChange((prev) => {
      if (mode === 'single') {
        return {
          ...prev,
          video_mode: 'single',
          lessons: [prev.lessons[0] ?? emptyLesson(0)],
        };
      }
      return {
        ...prev,
        video_mode: 'playlist',
        lessons: prev.lessons.length ? prev.lessons : [emptyLesson(0)],
      };
    });
  };

  const updateLesson = (index: number, patch: Partial<LessonDraft>) => {
    onChange((prev) => ({
      ...prev,
      lessons: prev.lessons.map((lesson, i) =>
        i === index ? { ...lesson, ...patch, order_index: i } : { ...lesson, order_index: i }
      ),
    }));
  };

  const addLesson = () => {
    onChange((prev) => ({
      ...prev,
      lessons: [...prev.lessons, emptyLesson(prev.lessons.length)],
    }));
  };

  const removeLesson = (index: number) => {
    onChange((prev) => {
      if (prev.lessons.length <= 1) return prev;
      return {
        ...prev,
        lessons: prev.lessons
          .filter((_, i) => i !== index)
          .map((lesson, i) => ({ ...lesson, order_index: i })),
      };
    });
  };

  const handleLessonDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = value.lessons.findIndex(
      (lesson, index) => lessonSortableId(lesson, index) === active.id
    );
    const newIndex = value.lessons.findIndex(
      (lesson, index) => lessonSortableId(lesson, index) === over.id
    );
    if (oldIndex < 0 || newIndex < 0) return;

    const reordered = arrayMove(value.lessons, oldIndex, newIndex).map((lesson, i) => ({
      ...lesson,
      order_index: i,
    }));

    onChange((prev) => ({
      ...prev,
      lessons: reordered,
    }));

    void onLessonReorderComplete?.(reordered);
  };

  const lessonSortableIds = value.lessons.map((lesson, index) => lessonSortableId(lesson, index));
  const reorderDisabled = disabled || uploading || activeUploadsRef.current > 0;

  const renderLessonRow = (lesson: LessonDraft, index: number, dragHandle?: ReactNode) => (
    <LessonVideoRow
      key={lesson.id ?? `draft-${index}`}
      lesson={lesson}
      index={index}
      dragHandle={dragHandle}
      label={
        lessonLabel
          ? `${lessonLabel} ${index + 1}`
          : value.video_mode === 'single'
            ? 'Video'
            : `Video ${index + 1}`
      }
      showDescription={hideModeSelector || value.video_mode === 'playlist'}
      canRemove={(hideModeSelector || value.video_mode === 'playlist') && value.lessons.length > 1}
      courseId={courseId}
      getContent={getContent}
      disabled={disabled}
      isUploading={uploading || activeUploadsRef.current > 0}
      onUpdate={(patch) => updateLesson(index, patch)}
      onRemove={() => removeLesson(index)}
      onUploadActivity={setUploadActivity}
      onPersisted={onPersisted}
      getModuleSyncPayload={getModuleSyncPayload}
      onPersistedCourse={onPersistedCourse}
      showLessonTimeline={showLessonTimeline}
      showLessonLearning={showLessonLearning}
      showLessonTitle={showLessonTitle}
      onSaveLessonChapters={
        onSaveLessonChapters ? (rowLesson) => onSaveLessonChapters(rowLesson, index) : undefined
      }
      savingChapters={savingChaptersLessonId === (lesson.id ?? `draft-${index}`)}
      chaptersSaveError={lesson.id ? getChaptersSaveError?.(lesson.id) : undefined}
      notesSaveError={lesson.id ? getNotesSaveError?.(lesson.id) : undefined}
      resourcesSaveError={lesson.id ? getResourcesSaveError?.(lesson.id) : undefined}
      onLessonNotesDirty={onLessonNotesDirty}
      onLessonNotesSaved={onLessonNotesSaved}
      onLessonResourcesDirty={onLessonResourcesDirty}
      onLessonResourcesSaved={onLessonResourcesSaved}
    />
  );

  return (
    <div className="space-y-4 rounded-lg border p-4">
      <div className="space-y-2">
        <h2 className="font-semibold">Course videos</h2>
        <p className="text-sm text-muted-foreground">
          Videos upload as soon as you select a file — progress, encoding, and readiness appear
          below as each stage completes.
        </p>
      </div>

      {!hideModeSelector && (
        <div className="space-y-2">
          <Label>Video type</Label>
          <RadioGroup
            value={value.video_mode}
            onValueChange={(v) => setMode(v as VideoMode)}
            className="flex flex-col gap-2 sm:flex-row sm:gap-6"
            disabled={disabled || activeUploadsRef.current > 0}
          >
            <div className="flex items-center gap-2">
              <RadioGroupItem value="single" id="mode-single" />
              <Label htmlFor="mode-single" className="font-normal cursor-pointer">
                Single video
              </Label>
            </div>
            <div className="flex items-center gap-2">
              <RadioGroupItem value="playlist" id="mode-playlist" />
              <Label htmlFor="mode-playlist" className="font-normal cursor-pointer">
                Playlist (multiple videos)
              </Label>
            </div>
          </RadioGroup>
        </div>
      )}

      <Alert>
        <AlertDescription>
          Adaptive quality is generated automatically after upload. You can leave this page once
          processing shows &quot;Checks complete&quot;.
        </AlertDescription>
      </Alert>

      <div className="space-y-4">
        {allowLessonReorder ? (
          <>
            <p className="text-xs text-muted-foreground">
              Drag lessons by the handle to change their order in this module.
            </p>
            <DndContext
              sensors={lessonSensors}
              collisionDetection={closestCenter}
              onDragEnd={handleLessonDragEnd}
            >
              <SortableContext items={lessonSortableIds} strategy={verticalListSortingStrategy}>
                {value.lessons.map((lesson, index) => (
                  <SortableLessonShell
                    key={lessonSortableIds[index]}
                    id={lessonSortableIds[index]}
                    disabled={reorderDisabled}
                  >
                    {(dragHandle) => renderLessonRow(lesson, index, dragHandle)}
                  </SortableLessonShell>
                ))}
              </SortableContext>
            </DndContext>
          </>
        ) : (
          value.lessons.map((lesson, index) => renderLessonRow(lesson, index))
        )}
      </div>

      {(hideModeSelector || value.video_mode === 'playlist') && (
        <Button
          type="button"
          variant="outline"
          onClick={addLesson}
          disabled={disabled || activeUploadsRef.current > 0}
        >
          <Plus className="mr-2 h-4 w-4" />
          {hideModeSelector ? 'Add lesson' : 'Add video to playlist'}
        </Button>
      )}
    </div>
  );
}
