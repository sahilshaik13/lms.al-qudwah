'use client';

import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import Hls from 'hls.js';
import {
  CheckCircle2,
  Circle,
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
import { Course, LessonVideoStatus, VideoMode } from '@/lib/types';
import {
  attachLessonVideo,
  createStreamUploadSession,
  getStreamAssetStatus,
  syncCourseContent,
  uploadToBunnyTus,
} from '@/lib/data-api';

export interface LessonDraft {
  id?: string;
  title: string;
  video_asset_id?: string;
  video_status?: LessonVideoStatus;
  video_duration_seconds?: number;
  video_max_height?: number;
  upload_progress?: number;
  upload_filename?: string;
  upload_filesize?: number;
  description?: string;
  order_index: number;
}

export interface CourseContentDraft {
  video_mode: VideoMode;
  lessons: LessonDraft[];
}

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
    pending_upload: 'Choose a video file to upload to Bunny Stream',
    preparing: 'Creating upload session…',
    uploading: `Uploading to Bunny Stream — ${progress}%`,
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
}: {
  assetId: string;
  title: string;
  filename?: string;
  durationSeconds?: number;
  maxHeight?: number;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playbackUrl, setPlaybackUrl] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setPreviewError(null);
    getStreamAssetStatus(assetId)
      .then((status) => {
        if (!cancelled) {
          setPlaybackUrl(status?.playback_hls_url || null);
          if (!status) {
            setPreviewError('Video no longer available — please upload again.');
          }
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setPreviewError(err instanceof Error ? err.message : 'Preview unavailable');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [assetId]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !playbackUrl) return;

    if (Hls.isSupported() && playbackUrl.includes('.m3u8')) {
      const hls = new Hls();
      hls.loadSource(playbackUrl);
      hls.attachMedia(video);
      return () => hls.destroy();
    }

    video.src = playbackUrl;
    return () => {
      video.removeAttribute('src');
      video.load();
    };
  }, [playbackUrl]);

  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-lg border bg-black">
        <div className="aspect-video">
          {previewError ? (
            <div className="flex h-full items-center justify-center px-4 text-center text-sm text-white/80">
              {previewError}
            </div>
          ) : playbackUrl ? (
            <video
              ref={videoRef}
              className="h-full w-full"
              controls
              playsInline
              aria-label={title || filename || 'Uploaded video preview'}
            />
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-white/80">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Loading preview…
            </div>
          )}
        </div>
      </div>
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
  disabled?: boolean;
  isUploading?: boolean;
  onUpdate: (patch: Partial<LessonDraft>) => void;
  onRemove: () => void;
  onUploadActivity: (active: boolean) => void;
  onPersisted?: () => void;
}

function LessonVideoRow({
  lesson,
  index,
  label,
  showDescription,
  canRemove,
  courseId,
  getContent,
  disabled,
  isUploading,
  onUpdate,
  onRemove,
  onUploadActivity,
  onPersisted,
}: LessonVideoRowProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const resumePollAssetRef = useRef<string | null>(null);
  const activeUploadRef = useRef(false);
  const [uploadError, setUploadError] = useState('');
  const [processingTick, setProcessingTick] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  const [persisted, setPersisted] = useState(false);

  const status = lesson.video_status ?? 'pending_upload';
  const progress = lesson.upload_progress ?? 0;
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
      } else {
        const content = getContent();
        const lessons = content.lessons.map((row, rowIndex) => {
          const source = rowIndex === index ? { ...row, ...lessonDraft, video_asset_id: assetId } : row;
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
        }).filter((row) => row.video_asset_id);

        await syncCourseContent(courseId, {
          video_mode: content.video_mode,
          lessons,
        });
      }

      setPersisted(true);
      onPersisted?.();
    },
    [courseId, getContent, index, onPersisted]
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
        // Bunny may need a moment to index a brand-new upload.
        if (missingStreak < 6 && attempt < 12) {
          await new Promise((resolve) => window.setTimeout(resolve, 2000));
          continue;
        }
        clearMissingAsset();
        setUploadError('Video not found in Bunny Stream. Check library settings or upload again.');
        return 'failed';
      }
      missingStreak = 0;
      onUpdate({
        video_status: statusData.status,
        video_duration_seconds: statusData.duration_seconds ?? undefined,
        video_max_height: statusData.max_height ?? undefined,
        upload_progress: statusData.status === 'ready' ? 100 : undefined,
      });
      if (statusData.status === 'ready' || statusData.status === 'failed') {
        if (statusData.status === 'failed') {
          setUploadError('Bunny Stream could not process this file. Try another format or retry.');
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
      const session = await createStreamUploadSession(file.name);
      resumePollAssetRef.current = session.asset_id;
      onUpdate({
        video_asset_id: session.asset_id,
        video_status: 'uploading',
        upload_progress: 0,
      });

      await uploadToBunnyTus(session, file, (percent) => {
        onUpdate({
          upload_progress: percent,
          video_status: percent >= 100 ? 'uploaded' : 'uploading',
        });
      });

      const derivedTitle = file.name.replace(/\.[^/.]+$/, '');
      onUpdate({
        video_status: 'processing',
        upload_progress: 100,
        video_asset_id: session.asset_id,
        upload_filename: file.name,
        upload_filesize: file.size,
        title: derivedTitle,
      });

      const draftAfterUpload: LessonDraft = {
        ...lesson,
        upload_filename: file.name,
        upload_filesize: file.size,
        video_asset_id: session.asset_id,
        video_status: 'processing',
        upload_progress: 100,
        title: derivedTitle,
      };

      try {
        await persistToCourse(session.asset_id, draftAfterUpload);
      } catch (persistErr) {
        console.warn('[video] Auto-save to course failed (save manually):', persistErr);
      }

      const finalStatus = await pollAssetUntilFinal(session.asset_id);
      if (finalStatus === 'failed') {
        setUploadError('Bunny Stream could not process this file. Try another format or retry.');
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
        <span className="text-sm font-medium">{label}</span>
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
                Upload starts immediately to Bunny Stream (MP4, WebM, MOV)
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

        {status === 'ready' && lesson.video_asset_id ? (
          <VideoReadyPreview
            assetId={lesson.video_asset_id}
            title={lesson.title}
            filename={lesson.upload_filename}
            durationSeconds={lesson.video_duration_seconds}
            maxHeight={lesson.video_max_height}
          />
        ) : showPipeline ? (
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

      {showDescription && (
        <div className="space-y-2">
          <Label htmlFor={`lesson-desc-${index}`}>Description (optional)</Label>
          <Textarea
            id={`lesson-desc-${index}`}
            value={lesson.description ?? ''}
            onChange={(e) => onUpdate({ description: e.target.value })}
            rows={2}
            disabled={disabled || isUploadActive(status)}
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
}

export function CourseVideoEditor({
  value,
  onChange,
  courseId,
  disabled,
  uploading,
  onUploadingChange,
  onPersisted,
}: CourseVideoEditorProps) {
  const activeUploadsRef = useRef(0);
  const contentRef = useRef(value);
  contentRef.current = value;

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

  return (
    <div className="space-y-4 rounded-lg border p-4">
      <div className="space-y-2">
        <h2 className="font-semibold">Course videos</h2>
        <p className="text-sm text-muted-foreground">
          Videos upload to Bunny Stream as soon as you select a file — upload progress, encoding,
          and readiness appear below as each stage completes.
        </p>
      </div>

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

      <Alert>
        <AlertDescription>
          Adaptive quality is generated automatically after upload. You can leave this page once
          processing shows &quot;Checks complete&quot;.
        </AlertDescription>
      </Alert>

      <div className="space-y-4">
        {value.lessons.map((lesson, index) => (
          <LessonVideoRow
            key={lesson.id ?? `draft-${index}`}
            lesson={lesson}
            index={index}
            label={value.video_mode === 'single' ? 'Video' : `Video ${index + 1}`}
            showDescription={value.video_mode === 'playlist'}
            canRemove={value.video_mode === 'playlist' && value.lessons.length > 1}
            courseId={courseId}
            getContent={getContent}
            disabled={disabled}
            isUploading={uploading || activeUploadsRef.current > 0}
            onUpdate={(patch) => updateLesson(index, patch)}
            onRemove={() => removeLesson(index)}
            onUploadActivity={setUploadActivity}
            onPersisted={onPersisted}
          />
        ))}
      </div>

      {value.video_mode === 'playlist' && (
        <Button
          type="button"
          variant="outline"
          onClick={addLesson}
          disabled={disabled || activeUploadsRef.current > 0}
        >
          <Plus className="mr-2 h-4 w-4" />
          Add video to playlist
        </Button>
      )}
    </div>
  );
}
