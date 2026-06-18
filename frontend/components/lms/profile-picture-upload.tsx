'use client';

import { useRef, useState } from 'react';
import { MaterialIcon } from '@/components/lms/material-icon';
import { ProfileAvatar } from '@/components/lms/profile-avatar';
import {
  convertImageFileToSvg,
  PROFILE_PICTURE_ACCEPT,
} from '@/lib/profile-picture-svg';
import { cn } from '@/lib/utils';

interface ProfilePictureUploadProps {
  name?: string | null;
  email?: string;
  profilePictureSvg?: string | null;
  profilePictureUrl?: string | null;
  onChange: (svg: string | null) => void | Promise<void>;
  size?: 'md' | 'lg';
  className?: string;
}

export function ProfilePictureUpload({
  name,
  email,
  profilePictureSvg,
  profilePictureUrl,
  onChange,
  size = 'lg',
  className,
}: ProfilePictureUploadProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [previewSvg, setPreviewSvg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const displaySvg = previewSvg ?? profilePictureSvg;

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setBusy(true);
    try {
      const svg = await convertImageFileToSvg(file);
      setPreviewSvg(svg);
      await onChange(svg);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not process image');
      setPreviewSvg(null);
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const handleRemove = async () => {
    setError('');
    setBusy(true);
    try {
      setPreviewSvg(null);
      await onChange(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not remove photo');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={cn('flex flex-col items-center gap-3', className)}>
      <button
        type="button"
        disabled={busy}
        onClick={() => inputRef.current?.click()}
        className="group relative rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        aria-label="Change profile photo"
      >
        <ProfileAvatar
          name={name}
          email={email}
          profilePictureSvg={displaySvg}
          profilePictureUrl={displaySvg ? null : profilePictureUrl}
          size={size}
          className="border-2 border-primary"
          fallbackSrc={undefined}
        />
        <div className="absolute inset-0 flex items-center justify-center rounded-full bg-black/45 opacity-0 transition-opacity group-hover:opacity-100 group-disabled:opacity-60">
          {busy ? (
            <MaterialIcon name="progress_activity" size={28} className="animate-spin text-white" />
          ) : (
            <MaterialIcon name="photo_camera" size={28} className="text-white" />
          )}
        </div>
      </button>

      <input
        ref={inputRef}
        type="file"
        accept={PROFILE_PICTURE_ACCEPT}
        className="sr-only"
        onChange={(e) => void handleFile(e.target.files?.[0])}
      />

      <div className="text-center">
        <button
          type="button"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
          className="text-sm font-semibold text-primary transition-colors hover:text-primary-fixed-dim disabled:opacity-50"
        >
          {busy ? 'Converting to SVG…' : 'Change photo'}
        </button>
        {displaySvg && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleRemove()}
            className="ms-3 text-sm text-on-surface-variant transition-colors hover:text-destructive disabled:opacity-50"
          >
            Remove
          </button>
        )}
        <p className="mt-1 text-xs text-on-surface-variant">
          JPG or PNG, max 800KB — converted to SVG for fast, sharp rendering
        </p>
        {error && (
          <p className="mt-1 text-xs text-destructive" role="alert">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
