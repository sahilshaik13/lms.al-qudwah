'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import { FastForward, Rewind } from 'lucide-react';
import { apiFetch, claimVideoPlayback, getVideoPlaybackStatus, heartbeatVideoPlayback, releaseVideoPlayback } from '@/lib/api-client';
import { LessonChapters } from '@/components/lesson-chapters';
import { MaterialIcon } from '@/components/lms/material-icon';
import type { LessonChapter } from '@/lib/types';
import { VideoPlayerSkeleton } from '@/components/lms/course-viewer-skeleton';
import { cn } from '@/lib/utils';

/** Poll while playing — detects seeks between heartbeats for skip analytics */
const POSITION_POLL_MS = 2000;

function formatClock(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

interface VideoPlayerProps {
  courseId: string;
  lessonId: string;
  title: string;
  embedPath: string;
  watchPath?: string;
  resumePath?: string;
  /** Called when the video finishes (after optional auto-advance countdown). */
  onEnded?: () => void;
  /** Title of the next lesson — shown in the auto-advance overlay. */
  nextLessonTitle?: string | null;
  chapters?: LessonChapter[];
  /** Pause playback while a quiz overlay is open. */
  forcePaused?: boolean;
  /** Fired on each timeupdate with current playback position in seconds. */
  onTimeUpdate?: (currentTime: number) => void;
  /** Stitch course-viewer controls (custom overlay, no native controls). */
  variant?: 'default' | 'stitch';
  /** When set, seeks playback to this position (e.g. sidebar section click). */
  seekToSeconds?: number | null;
  onSeekApplied?: () => void;
  /** Stitch variant: capture a timestamped note at the current playback position. */
  onAddNote?: (timestampSec: number) => void;
}

interface QualityOption {
  key: string;
  label: string;
  level: number;
}

interface CaptionTrack {
  lang: string;
  label: string;
  url: string;
}

export function VideoPlayer({
  courseId: _courseId,
  lessonId,
  title,
  embedPath,
  watchPath,
  resumePath,
  onEnded,
  nextLessonTitle,
  chapters = [],
  forcePaused = false,
  onTimeUpdate,
  variant = 'default',
  seekToSeconds = null,
  onSeekApplied,
  onAddNote,
}: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const seekBarRef = useRef<HTMLDivElement>(null);
  const hideControlsRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const watchInFlightRef = useRef(false);
  const isPlayingRef = useRef(false);
  const resumeAppliedRef = useRef(false);
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const embedRetryRef = useRef(0);
  const volumeBeforeMuteRef = useRef(1);

  const [playerUrl, setPlayerUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [speed, setSpeed] = useState(1);
  const [autoAdvance, setAutoAdvance] = useState<number | null>(null);
  const [qualityOptions, setQualityOptions] = useState<QualityOption[]>([
    { key: 'auto', label: 'Auto', level: -1 },
  ]);
  const [selectedQuality, setSelectedQuality] = useState<string>('auto');
  const [watchProgress, setWatchProgress] = useState<{
    watched_seconds: number;
    remaining_seconds: number;
    duration_seconds: number;
  } | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showQualityMenu, setShowQualityMenu] = useState(false);
  const [isSeekDragging, setIsSeekDragging] = useState(false);
  const [seekPreview, setSeekPreview] = useState<{ seconds: number; pct: number } | null>(
    null
  );
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [captionTracks, setCaptionTracks] = useState<CaptionTrack[]>([]);
  const [activeCaption, setActiveCaption] = useState<number | null>(null);
  const [playbackBlocked, setPlaybackBlocked] = useState<{
    message: string;
    holder_device_label?: string | null;
  } | null>(null);
  const lockHeartbeatRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const playbackLockEnabled = Boolean(watchPath && lessonId);
  const stitchUi = variant === 'stitch';
  const speedOptions = [0.75, 1, 1.25, 1.5, 2];

  const stopLockHeartbeat = useCallback(() => {
    if (lockHeartbeatRef.current) {
      clearInterval(lockHeartbeatRef.current);
      lockHeartbeatRef.current = null;
    }
  }, []);

  const applyPlaybackLockResult = useCallback(
    (result: Awaited<ReturnType<typeof claimVideoPlayback>>) => {
      if (result.allowed) {
        setPlaybackBlocked(null);
        return true;
      }
      setPlaybackBlocked({
        message:
          result.message ??
          'This video is being watched on another device. Close playback there to continue here.',
        holder_device_label: result.holder_device_label,
      });
      return false;
    },
    []
  );

  const claimBeforePlay = useCallback(async () => {
    if (!playbackLockEnabled) return true;
    try {
      const result = await claimVideoPlayback(lessonId);
      return applyPlaybackLockResult(result);
    } catch {
      return true;
    }
  }, [applyPlaybackLockResult, lessonId, playbackLockEnabled]);

  const startLockHeartbeat = useCallback(() => {
    if (!playbackLockEnabled) return;
    stopLockHeartbeat();
    lockHeartbeatRef.current = setInterval(() => {
      void heartbeatVideoPlayback(lessonId).then((result) => {
        if (!result.allowed) {
          videoRef.current?.pause();
          applyPlaybackLockResult(result);
          stopLockHeartbeat();
        }
      });
    }, 8000);
  }, [applyPlaybackLockResult, lessonId, playbackLockEnabled, stopLockHeartbeat]);

  useEffect(() => {
    if (!playbackLockEnabled) return;
    let cancelled = false;
    void getVideoPlaybackStatus().then((result) => {
      if (cancelled) return;
      if (result.blocked) {
        applyPlaybackLockResult({
          allowed: false,
          holder_device_label: result.holder_device_label,
          message: result.message,
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [applyPlaybackLockResult, lessonId, playbackLockEnabled]);

  useEffect(() => {
    return () => {
      stopLockHeartbeat();
      if (playbackLockEnabled) void releaseVideoPlayback();
    };
  }, [lessonId, playbackLockEnabled, stopLockHeartbeat]);

  const resetControlsHide = useCallback(() => {
    setControlsVisible(true);
    if (hideControlsRef.current) clearTimeout(hideControlsRef.current);
    hideControlsRef.current = setTimeout(() => {
      if (isPlayingRef.current) setControlsVisible(false);
    }, 1000);
  }, []);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    return () => {
      if (hideControlsRef.current) clearTimeout(hideControlsRef.current);
    };
  }, []);

  // Fetch the last watched position so playback can resume where the student left off.
  const applyResumePosition = useCallback(async () => {
    if (resumeAppliedRef.current || !resumePath) return;
    resumeAppliedRef.current = true;
    try {
      const data = await apiFetch<{
        position_seconds: number;
        watched_seconds: number;
        remaining_seconds: number;
        duration_seconds: number;
      }>(resumePath);
      const video = videoRef.current;
      const pos = data?.position_seconds ?? 0;
      setWatchProgress({
        watched_seconds: data.watched_seconds ?? 0,
        remaining_seconds: data.remaining_seconds ?? 0,
        duration_seconds: data.duration_seconds ?? 0,
      });
      if (video && pos > 0 && (!video.duration || pos < video.duration - 2)) {
        video.currentTime = pos;
      }
    } catch {
      // Resume is best-effort — never block playback.
    }
  }, [resumePath]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (forcePaused) {
      video.pause();
    }
  }, [forcePaused]);

  const sendPosition = useCallback(
    async (position: number) => {
      if (!watchPath || !videoRef.current) return;
      if (!isPlayingRef.current) return;
      if (watchInFlightRef.current) return;

      watchInFlightRef.current = true;
      try {
        await apiFetch<void>(watchPath, {
          method: 'POST',
          body: JSON.stringify({ position_seconds: Math.floor(position) }),
          suppressGlobalError: true,
        });
      } catch {
        // Analytics must not interrupt playback
      } finally {
        watchInFlightRef.current = false;
      }
    },
    [watchPath]
  );

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const startPolling = useCallback(() => {
    if (!watchPath) return;
    stopPolling();

    const tick = () => {
      const video = videoRef.current;
      if (!video || !isPlayingRef.current) return;
      void sendPosition(video.currentTime);
    };

    void tick();
    pollRef.current = setInterval(tick, POSITION_POLL_MS);
  }, [sendPosition, stopPolling, watchPath]);

  useEffect(() => {
    let cancelled = false;

    const loadEmbed = async () => {
      setLoading(true);
      setError(null);
      resumeAppliedRef.current = false;
      embedRetryRef.current = 0;
      setAutoAdvance(null);
      setCaptionTracks([]);
      setActiveCaption(null);
      try {
        const data = await apiFetch<{
          player_url: string;
          video_status?: string;
          captions?: CaptionTrack[];
        }>(embedPath);
        if (!cancelled) {
          setCaptionTracks(data.captions ?? []);
          if (data.video_status && data.video_status !== 'ready') {
            setError(
              data.video_status === 'processing' || data.video_status === 'uploaded'
                ? 'Video is still processing. Check back in a minute.'
                : 'Video is not ready for playback yet.'
            );
            setPlayerUrl(null);
          } else {
            setPlayerUrl(data.player_url);
          }
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load video');
          setPlayerUrl(null);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void loadEmbed();
    return () => {
      cancelled = true;
    };
  }, [embedPath]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !playerUrl) return;

    video.querySelectorAll('track').forEach((track) => track.remove());
    captionTracks.forEach((caption) => {
      const track = document.createElement('track');
      track.kind = 'captions';
      track.label = caption.label;
      track.srclang = caption.lang;
      track.src = caption.url;
      video.appendChild(track);
    });
  }, [captionTracks, playerUrl]);

  const toggleCaptions = useCallback(() => {
    const video = videoRef.current;
    if (!video?.textTracks?.length) return;

    if (activeCaption === null) {
      setActiveCaption(0);
      for (let i = 0; i < video.textTracks.length; i += 1) {
        video.textTracks[i].mode = i === 0 ? 'showing' : 'hidden';
      }
      return;
    }

    setActiveCaption(null);
    for (let i = 0; i < video.textTracks.length; i += 1) {
      video.textTracks[i].mode = 'hidden';
    }
  }, [activeCaption]);

  useEffect(() => {
    return () => {
      isPlayingRef.current = false;
      stopPolling();
      if (countdownRef.current) clearInterval(countdownRef.current);
      hlsRef.current?.destroy();
      hlsRef.current = null;
    };
  }, [stopPolling]);

  const refreshSignedPlaybackUrl = useCallback(async () => {
    if (embedRetryRef.current >= 2) return false;
    embedRetryRef.current += 1;
    try {
      const data = await apiFetch<{ player_url: string; video_status?: string }>(embedPath);
      if (data.video_status && data.video_status !== 'ready') return false;
      setPlayerUrl(data.player_url);
      return true;
    } catch {
      return false;
    }
  }, [embedPath]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !playerUrl) return;

    hlsRef.current?.destroy();
    hlsRef.current = null;
    setQualityOptions([{ key: 'auto', label: 'Auto', level: -1 }]);
    setSelectedQuality('auto');

    if (Hls.isSupported() && playerUrl.includes('.m3u8')) {
      const hls = new Hls();
      hlsRef.current = hls;
      hls.loadSource(playerUrl);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        const byHeight = new Map<number, number>();
        hls.levels.forEach((lvl, idx) => {
          const height = lvl.height || 0;
          if (height > 0 && !byHeight.has(height)) {
            byHeight.set(height, idx);
          }
        });
        const options: QualityOption[] = [{ key: 'auto', label: 'Auto', level: -1 }];
        [...byHeight.entries()]
          .sort((a, b) => b[0] - a[0])
          .forEach(([height, level]) => {
            options.push({ key: String(level), label: `${height}p`, level });
          });
        setQualityOptions(options);
      });
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal) return;
        const statusCode = data.response?.code;
        const isExpired =
          statusCode === 403 || statusCode === 401 || data.type === Hls.ErrorTypes.NETWORK_ERROR;
        if (!isExpired) return;
        void refreshSignedPlaybackUrl();
      });
      return () => {
        hls.destroy();
        if (hlsRef.current === hls) hlsRef.current = null;
      };
    }

    video.src = playerUrl;
    return () => {
      video.removeAttribute('src');
      video.load();
    };
  }, [playerUrl, refreshSignedPlaybackUrl]);

  const stopCountdown = useCallback(() => {
    if (countdownRef.current) {
      clearInterval(countdownRef.current);
      countdownRef.current = null;
    }
    setAutoAdvance(null);
  }, []);

  const startCountdown = useCallback(() => {
    if (!onEnded) return;
    if (countdownRef.current) clearInterval(countdownRef.current);
    setAutoAdvance(5);
    countdownRef.current = setInterval(() => {
      setAutoAdvance((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          if (countdownRef.current) clearInterval(countdownRef.current);
          countdownRef.current = null;
          onEnded();
          return null;
        }
        return prev - 1;
      });
    }, 1000);
  }, [onEnded]);

  const handleSeekBy = useCallback((seconds: number) => {
    const video = videoRef.current;
    if (!video) return;
    const next = Math.max(0, Math.min(video.duration || Infinity, video.currentTime + seconds));
    video.currentTime = next;
    if (isPlayingRef.current) {
      void sendPosition(next);
    }
  }, [sendPosition]);

  const handleSpeedChange = useCallback((value: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.playbackRate = value;
    setSpeed(value);
  }, []);

  const seekTo = useCallback(
    (seconds: number) => {
      const video = videoRef.current;
      if (!video) return;
      video.currentTime = seconds;
      if (isPlayingRef.current) {
        void sendPosition(seconds);
      }
    },
    [sendPosition]
  );

  useEffect(() => {
    if (seekToSeconds == null || loading || !playerUrl) return;
    seekTo(seekToSeconds);
    onSeekApplied?.();
  }, [seekToSeconds, loading, playerUrl, seekTo, onSeekApplied]);

  const handleQualityChange = useCallback((key: string) => {
    setSelectedQuality(key);
    setShowQualityMenu(false);
    const hls = hlsRef.current;
    if (!hls) return;
    const level = key === 'auto' ? -1 : Number(key);
    hls.currentLevel = Number.isFinite(level) ? level : -1;
  }, []);

  const applyVolume = useCallback((nextVolume: number, isMuted: boolean) => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = isMuted;
    video.volume = isMuted ? 0 : nextVolume;
  }, []);

  useEffect(() => {
    applyVolume(volume, muted);
  }, [volume, muted, playerUrl, applyVolume]);

  const handleVolumeChange = useCallback(
    (value: number) => {
      setVolume(value);
      if (value === 0) {
        setMuted(true);
      } else {
        setMuted(false);
        volumeBeforeMuteRef.current = value;
      }
      resetControlsHide();
    },
    [resetControlsHide]
  );

  const toggleMute = useCallback(() => {
    if (muted || volume === 0) {
      const restored = volumeBeforeMuteRef.current > 0 ? volumeBeforeMuteRef.current : 1;
      setVolume(restored);
      setMuted(false);
    } else {
      volumeBeforeMuteRef.current = volume;
      setMuted(true);
    }
    resetControlsHide();
  }, [muted, volume, resetControlsHide]);

  const volumeIcon =
    muted || volume === 0
      ? 'volume_off'
      : volume < 0.35
        ? 'volume_mute'
        : volume < 0.7
          ? 'volume_down'
          : 'volume_up';

  const togglePlay = useCallback(async () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      const allowed = await claimBeforePlay();
      if (!allowed) return;
      try {
        await video.play();
      } catch {
        // Autoplay or lock race — ignore
      }
    } else {
      video.pause();
    }
    resetControlsHide();
  }, [claimBeforePlay, resetControlsHide]);

  const positionFromClientX = useCallback(
    (clientX: number) => {
      const bar = seekBarRef.current;
      const total = duration || videoRef.current?.duration || 0;
      if (!bar || total <= 0) return null;
      const rect = bar.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      return { seconds: ratio * total, pct: ratio * 100 };
    },
    [duration]
  );

  const applySeekPosition = useCallback(
    (seconds: number, commitWatch = false) => {
      const video = videoRef.current;
      if (!video) return;
      video.currentTime = seconds;
      setCurrentTime(seconds);
      if (commitWatch && isPlayingRef.current) void sendPosition(seconds);
      resetControlsHide();
    },
    [resetControlsHide, sendPosition]
  );

  const handleSeekPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (duration <= 0) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      setIsSeekDragging(true);
      const pos = positionFromClientX(e.clientX);
      if (pos) {
        setSeekPreview(pos);
        applySeekPosition(pos.seconds);
      }
    },
    [applySeekPosition, duration, positionFromClientX]
  );

  const handleSeekPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (duration <= 0) return;
      const pos = positionFromClientX(e.clientX);
      if (!pos) return;
      if (isSeekDragging) {
        setSeekPreview(pos);
        applySeekPosition(pos.seconds);
      } else {
        setSeekPreview(pos);
      }
    },
    [applySeekPosition, duration, isSeekDragging, positionFromClientX]
  );

  const handleSeekPointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (isSeekDragging) {
        const pos = positionFromClientX(e.clientX);
        if (pos) applySeekPosition(pos.seconds, true);
      }
      setIsSeekDragging(false);
      setSeekPreview(null);
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    },
    [applySeekPosition, isSeekDragging, positionFromClientX]
  );

  const handleSeekPointerLeave = useCallback(() => {
    if (!isSeekDragging) setSeekPreview(null);
  }, [isSeekDragging]);

  const cycleSpeed = useCallback(() => {
    const idx = speedOptions.indexOf(speed);
    const next = speedOptions[(idx + 1) % speedOptions.length];
    handleSpeedChange(next);
    resetControlsHide();
  }, [handleSpeedChange, resetControlsHide, speed, speedOptions]);

  const toggleFullscreen = useCallback(async () => {
    const el = containerRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) await el.requestFullscreen();
      else await document.exitFullscreen();
    } catch {
      // Fullscreen may be blocked by browser policy
    }
    resetControlsHide();
  }, [resetControlsHide]);

  const selectedQualityLabel =
    qualityOptions.find((q) => q.key === selectedQuality)?.label ?? 'Auto';

  const progressPct = duration > 0 ? (currentTime / duration) * 100 : 0;
  const thumbPct = seekPreview?.pct ?? progressPct;
  const displayTime =
    isSeekDragging && seekPreview ? seekPreview.seconds : currentTime;

  if (loading) {
    return <VideoPlayerSkeleton className="h-full w-full" />;
  }

  if (error || !playerUrl) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-black px-6 text-center text-white">
        {error || 'Video unavailable'}
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="group relative h-full w-full overflow-hidden bg-surface-container-highest"
      onContextMenu={(e) => e.preventDefault()}
      onMouseMove={stitchUi ? resetControlsHide : undefined}
      onTouchStart={stitchUi ? resetControlsHide : undefined}
    >
      <video
        ref={videoRef}
        className="h-full w-full bg-black object-contain"
        controls={!stitchUi}
        controlsList="nodownload noplaybackrate noremoteplayback"
        disablePictureInPicture
        playsInline
        onClick={stitchUi ? togglePlay : undefined}
        onLoadedMetadata={() => {
          const video = videoRef.current;
          if (video?.duration) setDuration(video.duration);
          applyVolume(volume, muted);
          void applyResumePosition();
        }}
        onPlay={(event) => {
          void (async () => {
            if (playbackLockEnabled) {
              const allowed = await claimBeforePlay();
              if (!allowed) {
                event.currentTarget.pause();
                return;
              }
            }
            isPlayingRef.current = true;
            setIsPlaying(true);
            stopCountdown();
            startPolling();
            startLockHeartbeat();
            resetControlsHide();
          })();
        }}
        onPause={() => {
          isPlayingRef.current = false;
          setIsPlaying(false);
          setControlsVisible(true);
          stopPolling();
          stopLockHeartbeat();
          if (playbackLockEnabled) void releaseVideoPlayback();
        }}
        onEnded={() => {
          isPlayingRef.current = false;
          setIsPlaying(false);
          setControlsVisible(true);
          stopPolling();
          stopLockHeartbeat();
          if (playbackLockEnabled) void releaseVideoPlayback();
          if (onEnded) startCountdown();
        }}
        onTimeUpdate={() => {
          const video = videoRef.current;
          if (!video) return;
          setCurrentTime(video.currentTime);
          if (video.duration) setDuration(video.duration);
          onTimeUpdate?.(video.currentTime);
          if (watchProgress && video.duration > 0) {
            const watched = Math.min(Math.floor(video.currentTime), Math.floor(video.duration));
            setWatchProgress((prev) =>
              prev
                ? {
                    ...prev,
                    watched_seconds: Math.max(prev.watched_seconds, watched),
                    remaining_seconds: Math.max(0, Math.floor(video.duration) - watched),
                    duration_seconds: Math.floor(video.duration),
                  }
                : prev
            );
          }
        }}
        aria-label={title}
        data-testid="lesson-video-element"
      />

      {playbackBlocked && (
        <div
          className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-4 bg-black/85 px-6 text-center text-white"
          data-testid="playback-lock-overlay"
        >
          <MaterialIcon name="devices" size={40} className="text-primary" />
          <p className="max-w-md text-lg font-semibold">{playbackBlocked.message}</p>
          {playbackBlocked.holder_device_label ? (
            <p className="text-sm text-white/70">
              Active on: {playbackBlocked.holder_device_label}
            </p>
          ) : null}
          <button
            type="button"
            onClick={() => {
              void getVideoPlaybackStatus().then((result) => {
                if (!result.blocked) {
                  setPlaybackBlocked(null);
                } else {
                  applyPlaybackLockResult({
                    allowed: false,
                    holder_device_label: result.holder_device_label,
                    message: result.message,
                  });
                }
              });
            }}
            className="rounded-full border border-white/30 px-5 py-2 text-sm font-semibold hover:bg-white/10"
          >
            Check again
          </button>
        </div>
      )}

      {autoAdvance !== null && (
        <div
          className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-black/80 px-6 text-center text-white"
          data-testid="auto-advance-overlay"
        >
          <p className="text-sm uppercase tracking-widest text-white/60">Up next in {autoAdvance}s</p>
          <p className="max-w-md text-xl font-semibold">{nextLessonTitle || 'Next lesson'}</p>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                stopCountdown();
                onEnded?.();
              }}
              className="rounded-full bg-white px-5 py-2 text-sm font-semibold text-black hover:bg-white/90"
              data-testid="auto-advance-play-now"
            >
              Play now
            </button>
            <button
              type="button"
              onClick={stopCountdown}
              className="rounded-full bg-white/10 px-5 py-2 text-sm font-semibold hover:bg-white/20"
              data-testid="auto-advance-cancel"
            >
              Stay on this lesson
            </button>
          </div>
        </div>
      )}
      {chapters.length > 0 && !stitchUi && (
        <div className="absolute right-2 top-2 z-10 max-h-[40%] w-48 overflow-y-auto rounded-md bg-black/75 p-2 text-white backdrop-blur">
          <LessonChapters chapters={chapters} onSeek={seekTo} />
        </div>
      )}

      {stitchUi && (
        <>
          <div
            className={cn(
              'absolute inset-x-0 bottom-0 z-10 h-[42%] pointer-events-none video-gradient transition-opacity duration-300',
              controlsVisible || !isPlaying ? 'opacity-100' : 'opacity-0'
            )}
            aria-hidden
          />

          <div
            className={cn(
              'absolute inset-0 z-20 flex items-center justify-center gap-6 pointer-events-none transition-opacity duration-300',
              controlsVisible || !isPlaying ? 'opacity-100' : 'opacity-0'
            )}
          >
            <button
              type="button"
              aria-label="Rewind 5 seconds"
              onClick={() => handleSeekBy(-5)}
              className="pointer-events-auto w-11 h-11 rounded-full flex items-center justify-center text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)] hover:text-primary bg-transparent"
            >
              <MaterialIcon name="replay_5" size={28} />
            </button>
            <button
              type="button"
              aria-label={isPlaying ? 'Pause' : 'Play'}
              onClick={togglePlay}
              className="pointer-events-auto w-14 h-14 rounded-full flex items-center justify-center text-black bg-primary hover:bg-primary-fixed shadow-lg shadow-primary/20"
            >
              <MaterialIcon name={isPlaying ? 'pause' : 'play_arrow'} size={32} filled />
            </button>
            <button
              type="button"
              aria-label="Forward 5 seconds"
              onClick={() => handleSeekBy(5)}
              className="pointer-events-auto w-11 h-11 rounded-full flex items-center justify-center text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)] hover:text-primary bg-transparent"
            >
              <MaterialIcon name="forward_5" size={28} />
            </button>
          </div>

          <div
            className={cn(
              'absolute inset-x-0 bottom-0 z-20 pt-14 pb-2 px-3 flex flex-col justify-end transition-opacity duration-300',
              controlsVisible || !isPlaying
                ? 'opacity-100'
                : 'opacity-0 pointer-events-none'
            )}
          >
            <div
              ref={seekBarRef}
              className="w-full relative h-6 flex items-center cursor-pointer mb-2 group/seek touch-none select-none"
              onPointerDown={handleSeekPointerDown}
              onPointerMove={handleSeekPointerMove}
              onPointerUp={handleSeekPointerUp}
              onPointerCancel={handleSeekPointerUp}
              onPointerLeave={handleSeekPointerLeave}
              role="slider"
              aria-valuemin={0}
              aria-valuemax={duration}
              aria-valuenow={currentTime}
              aria-label="Seek"
            >
              <div className="absolute w-full h-1.5 bg-white/30 rounded-full overflow-hidden">
                <div
                  className="absolute top-0 left-0 h-full bg-primary rounded-full"
                  style={{ width: `${thumbPct}%` }}
                />
              </div>
              {duration > 0 &&
                chapters.map((ch) => (
                  <div
                    key={`${ch.title}-${ch.start_seconds}`}
                    className="absolute h-2 w-0.5 bg-white/70 pointer-events-none"
                    style={{ left: `${(ch.start_seconds / duration) * 100}%` }}
                  />
                ))}
              {seekPreview && (
                <div
                  className="absolute bottom-full mb-2 -translate-x-1/2 pointer-events-none z-30"
                  style={{ left: `${seekPreview.pct}%` }}
                >
                  <span className="rounded-md bg-black/90 px-2.5 py-1 text-sm font-semibold text-white tabular-nums shadow-lg ring-1 ring-white/20">
                    {formatClock(Math.floor(seekPreview.seconds))}
                  </span>
                </div>
              )}
              <div
                className={cn(
                  'absolute h-4 w-4 bg-primary rounded-full shadow-md -translate-x-1/2 transition-transform ring-2 ring-black/30',
                  isSeekDragging || seekPreview
                    ? 'scale-100'
                    : 'scale-0 group-hover/seek:scale-100'
                )}
                style={{ left: `${thumbPct}%` }}
              />
            </div>

            <div className="flex justify-between items-center w-full font-text-mono text-xs font-bold text-white drop-shadow-[0_1px_4px_rgba(0,0,0,1)]">
              <div className="flex items-center gap-2 sm:gap-3 leading-tight text-[10px] sm:text-xs">
                <button
                  type="button"
                  onClick={togglePlay}
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                  className="hover:text-primary flex items-center justify-center p-1"
                >
                  <MaterialIcon name={isPlaying ? 'pause' : 'play_arrow'} size={24} />
                </button>
                <div className="flex items-center gap-1 sm:gap-1.5">
                  <span className="tabular-nums tracking-wide">
                    {formatClock(Math.floor(displayTime))}
                  </span>
                  <span className="text-white/60">/</span>
                  <span className="tabular-nums tracking-wide text-white/80">
                    {duration > 0 ? formatClock(Math.floor(duration)) : '0:00'}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1 sm:gap-3">
                <div className="group/vol flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={toggleMute}
                    aria-label={muted ? 'Unmute' : 'Mute'}
                    className="hover:text-primary p-1.5"
                  >
                    <MaterialIcon name={volumeIcon} size={22} />
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={muted ? 0 : volume}
                    onChange={(e) => handleVolumeChange(parseFloat(e.target.value))}
                    aria-label="Volume"
                    className="hidden sm:block h-1.5 w-14 cursor-pointer accent-primary sm:w-20"
                  />
                </div>
                <button
                  type="button"
                  onClick={cycleSpeed}
                  className="flex items-center gap-1 hover:text-primary px-1.5 py-1.5 rounded bg-transparent font-black"
                >
                  <MaterialIcon name="speed" size={18} />
                  <span className="hidden sm:inline">{speed}X</span>
                </button>
                {onAddNote && (
                  <button
                    type="button"
                    onClick={() => onAddNote(Math.floor(displayTime))}
                    aria-label="Add note at current time"
                    className="flex items-center gap-1 hover:text-primary px-1.5 py-1.5 rounded bg-transparent font-black uppercase"
                    data-testid="add-note-at-time"
                  >
                    <MaterialIcon name="edit_note" size={18} />
                    <span className="hidden sm:inline">NOTE</span>
                  </button>
                )}
                {captionTracks.length > 0 && (
                  <button
                    type="button"
                    onClick={toggleCaptions}
                    aria-label={activeCaption !== null ? 'Hide captions' : 'Show captions'}
                    aria-pressed={activeCaption !== null}
                    className={cn(
                      'flex items-center gap-1 px-1.5 py-1.5 rounded bg-transparent font-black uppercase',
                      activeCaption !== null ? 'text-primary' : 'hover:text-primary'
                    )}
                    data-testid="caption-toggle"
                  >
                    <MaterialIcon name="closed_caption" size={18} />
                    <span className="hidden sm:inline">CC</span>
                  </button>
                )}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowQualityMenu((v) => !v)}
                    className="flex items-center gap-1 hover:text-primary px-1.5 py-1.5 rounded bg-transparent font-black uppercase"
                  >
                    <MaterialIcon name="high_quality" size={18} />
                    <span className="hidden sm:inline">{selectedQualityLabel.toUpperCase()}</span>
                  </button>
                  {showQualityMenu && (
                    <div className="absolute bottom-full right-0 mb-1 min-w-[88px] rounded-lg border border-surface-variant bg-surface-container-high py-1 shadow-lg">
                      {qualityOptions.map((q) => (
                        <button
                          key={q.key}
                          type="button"
                          onClick={() => handleQualityChange(q.key)}
                          className={cn(
                            'block w-full px-3 py-1.5 text-left text-xs hover:bg-surface-container',
                            selectedQuality === q.key && 'text-primary'
                          )}
                        >
                          {q.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                  onClick={() => void toggleFullscreen()}
                  className="hover:text-primary p-1.5 ml-1"
                >
                  <MaterialIcon
                    name={isFullscreen ? 'fullscreen_exit' : 'fullscreen'}
                    size={22}
                  />
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {!stitchUi && (
        <div className="absolute bottom-2 left-2 right-2 z-10 rounded-md bg-black/70 p-2 text-xs text-white backdrop-blur">
          {watchProgress && watchProgress.duration_seconds > 0 && (
            <p className="mb-1 text-[10px] text-white/70">
              Watched {formatClock(watchProgress.watched_seconds)} ·{' '}
              {formatClock(watchProgress.remaining_seconds)} left
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleSeekBy(-5)}
              className="inline-flex items-center gap-1 rounded bg-white/10 px-2 py-1 hover:bg-white/20"
            >
              <Rewind className="h-3.5 w-3.5" /> 5s
            </button>
            <button
              type="button"
              onClick={() => handleSeekBy(5)}
              className="inline-flex items-center gap-1 rounded bg-white/10 px-2 py-1 hover:bg-white/20"
            >
              <FastForward className="h-3.5 w-3.5" /> 5s
            </button>

            <label className="ml-2 inline-flex items-center gap-1">
              Speed
              <select
                value={String(speed)}
                onChange={(e) => handleSpeedChange(Number(e.target.value))}
                className="rounded bg-white/10 px-1 py-0.5"
              >
                <option value="0.5">0.5x</option>
                <option value="0.75">0.75x</option>
                <option value="1">1x</option>
                <option value="1.25">1.25x</option>
                <option value="1.5">1.5x</option>
                <option value="2">2x</option>
              </select>
            </label>

            <label className="inline-flex items-center gap-1">
              Quality
              <select
                value={selectedQuality}
                onChange={(e) => handleQualityChange(e.target.value)}
                className="rounded bg-white/10 px-1 py-0.5"
              >
                {qualityOptions.map((q) => (
                  <option key={q.key} value={q.key}>
                    {q.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
