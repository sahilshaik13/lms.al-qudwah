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
}: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isPlayingRef = useRef(false);

  const [playerUrl, setPlayerUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [speed, setSpeed] = useState(1);
  const [qualityOptions, setQualityOptions] = useState<QualityOption[]>([
    { key: 'auto', label: 'Auto', level: -1 },
  ]);
  const [selectedQuality, setSelectedQuality] = useState<string>('auto');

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
        onPlay={() => {
          isPlayingRef.current = true;
          startPolling();
        }}
        onPause={() => {
          isPlayingRef.current = false;
          stopPolling();
        }}
        onEnded={() => {
          isPlayingRef.current = false;
          stopPolling();
        }}
        onTimeUpdate={() => {
          const video = videoRef.current;
          if (!video || !isPlayingRef.current) return;
          void sendPosition(video.currentTime);
        }}
        aria-label={title}
      />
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
