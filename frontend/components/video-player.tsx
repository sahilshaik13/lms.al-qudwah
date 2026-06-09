'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import { FastForward, Rewind } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';

/** Poll while playing — detects seeks between heartbeats for skip analytics */
const POSITION_POLL_MS = 2000;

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
}

interface QualityOption {
  key: string;
  label: string;
  level: number;
}

export function VideoPlayer({
  courseId: _courseId,
  lessonId: _lessonId,
  title,
  embedPath,
  watchPath,
  resumePath,
  onEnded,
  nextLessonTitle,
}: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isPlayingRef = useRef(false);
  const resumeAppliedRef = useRef(false);
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [playerUrl, setPlayerUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [speed, setSpeed] = useState(1);
  const [autoAdvance, setAutoAdvance] = useState<number | null>(null);
  const [qualityOptions, setQualityOptions] = useState<QualityOption[]>([
    { key: 'auto', label: 'Auto', level: -1 },
  ]);
  const [selectedQuality, setSelectedQuality] = useState<string>('auto');

  // Fetch the last watched position so playback can resume where the student left off.
  const applyResumePosition = useCallback(async () => {
    if (resumeAppliedRef.current || !resumePath) return;
    resumeAppliedRef.current = true;
    try {
      const data = await apiFetch<{ position_seconds: number }>(resumePath);
      const video = videoRef.current;
      const pos = data?.position_seconds ?? 0;
      if (video && pos > 5 && (!video.duration || pos < video.duration - 5)) {
        video.currentTime = pos;
      }
    } catch {
      // Resume is best-effort — never block playback.
    }
  }, [resumePath]);

  const sendPosition = useCallback(
    async (position: number) => {
      if (!watchPath || !videoRef.current) return;
      if (!isPlayingRef.current) return;

      try {
        await apiFetch<void>(watchPath, {
          method: 'POST',
          body: JSON.stringify({ position_seconds: Math.floor(position) }),
        });
      } catch {
        // Analytics must not interrupt playback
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
      setAutoAdvance(null);
      try {
        const data = await apiFetch<{
          player_url: string;
          video_status?: string;
        }>(embedPath);
        if (!cancelled) {
          if (data.video_status && data.video_status !== 'ready') {
            setError(
              data.video_status === 'processing' || data.video_status === 'uploaded'
                ? 'Video is still processing on Bunny Stream. Check back in a minute.'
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
    return () => {
      isPlayingRef.current = false;
      stopPolling();
      if (countdownRef.current) clearInterval(countdownRef.current);
      hlsRef.current?.destroy();
      hlsRef.current = null;
    };
  }, [stopPolling]);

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
  }, [playerUrl]);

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

  const handleQualityChange = useCallback((key: string) => {
    setSelectedQuality(key);
    const hls = hlsRef.current;
    if (!hls) return;
    const level = key === 'auto' ? -1 : Number(key);
    hls.currentLevel = Number.isFinite(level) ? level : -1;
  }, []);

  if (loading) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-black text-white">
        Loading video...
      </div>
    );
  }

  if (error || !playerUrl) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-black px-6 text-center text-white">
        {error || 'Video unavailable'}
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-black" onContextMenu={(e) => e.preventDefault()}>
      <video
        ref={videoRef}
        className="h-full w-full bg-black"
        controls
        controlsList="nodownload noplaybackrate noremoteplayback"
        disablePictureInPicture
        playsInline
        onLoadedMetadata={() => {
          void applyResumePosition();
        }}
        onPlay={() => {
          isPlayingRef.current = true;
          stopCountdown();
          startPolling();
        }}
        onPause={() => {
          isPlayingRef.current = false;
          stopPolling();
        }}
        onEnded={() => {
          isPlayingRef.current = false;
          stopPolling();
          if (onEnded) startCountdown();
        }}
        onTimeUpdate={() => {
          const video = videoRef.current;
          if (!video || !isPlayingRef.current) return;
          void sendPosition(video.currentTime);
        }}
        aria-label={title}
        data-testid="lesson-video-element"
      />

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
      <div className="absolute bottom-2 left-2 right-2 z-10 rounded-md bg-black/70 p-2 text-xs text-white backdrop-blur">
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
    </div>
  );
}
