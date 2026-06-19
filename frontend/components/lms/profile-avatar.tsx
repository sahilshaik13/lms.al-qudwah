'use client';

import { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import { profileInitials, profileSvgToDataUrl } from '@/lib/profile-picture-svg';
import { cn } from '@/lib/utils';

type ProfileAvatarSize = 'xs' | 'sm' | 'header' | 'md' | 'lg';

const SIZE_CLASSES: Record<ProfileAvatarSize, string> = {
  xs: 'size-7 text-[10px]',
  sm: 'size-8 text-[10px]',
  header: 'size-9 text-[10px]',
  md: 'size-12 text-xs',
  lg: 'size-24 text-sm',
};

const PIXEL_SIZES: Record<ProfileAvatarSize, number> = {
  xs: 28,
  sm: 32,
  header: 36,
  md: 48,
  lg: 96,
};

interface ProfileAvatarProps {
  name?: string | null;
  email?: string;
  profilePictureSvg?: string | null;
  profilePictureUrl?: string | null;
  size?: ProfileAvatarSize;
  className?: string;
  /** @deprecated Prefer initials when no custom SVG is set. */
  fallbackSrc?: string;
}

export function ProfileAvatar({
  name,
  email,
  profilePictureSvg,
  profilePictureUrl,
  size = 'sm',
  className,
  fallbackSrc,
}: ProfileAvatarProps) {
  const [rasterLoadFailed, setRasterLoadFailed] = useState(false);
  const [svgLoadFailed, setSvgLoadFailed] = useState(false);
  const initials = profileInitials(name, email);
  const pixel = PIXEL_SIZES[size];
  const svgMarkup = profilePictureSvg?.trim() || '';

  useEffect(() => {
    setSvgLoadFailed(false);
    setRasterLoadFailed(false);
  }, [svgMarkup, profilePictureUrl]);

  const blobUrl = useMemo(() => {
    if (!svgMarkup || typeof window === 'undefined') return null;
    try {
      const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
      return URL.createObjectURL(blob);
    } catch {
      return null;
    }
  }, [svgMarkup]);

  useEffect(() => {
    if (!blobUrl) return;
    return () => URL.revokeObjectURL(blobUrl);
  }, [blobUrl]);

  const dataUrl = svgMarkup ? profileSvgToDataUrl(svgMarkup) : null;
  const svgSrc = blobUrl || dataUrl;
  const showSvg = Boolean(svgSrc) && !svgLoadFailed;

  if (showSvg && svgSrc) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- user-uploaded SVG (blob/data URL)
      <img
        src={svgSrc}
        alt={name?.trim() || 'Profile'}
        width={pixel}
        height={pixel}
        onError={() => setSvgLoadFailed(true)}
        className={cn(
          'shrink-0 rounded-full border border-outline-variant object-cover bg-surface-container',
          SIZE_CLASSES[size],
          className
        )}
      />
    );
  }

  const photoUrl = profilePictureUrl?.trim();
  if (photoUrl && !rasterLoadFailed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- Google/OAuth profile photo URL
      <img
        src={photoUrl}
        alt={name?.trim() || 'Profile'}
        width={pixel}
        height={pixel}
        onError={() => setRasterLoadFailed(true)}
        referrerPolicy="no-referrer"
        className={cn(
          'shrink-0 rounded-full border border-outline-variant object-cover bg-surface-container',
          SIZE_CLASSES[size],
          className
        )}
      />
    );
  }

  if (fallbackSrc) {
    return (
      <div
        className={cn(
          'relative shrink-0 overflow-hidden rounded-full border border-outline-variant',
          SIZE_CLASSES[size],
          className
        )}
      >
        <Image
          src={fallbackSrc}
          alt={name?.trim() || 'Profile'}
          fill
          className="object-cover"
          sizes={`${pixel}px`}
        />
      </div>
    );
  }

  return (
    <div
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full border border-primary/30 bg-primary/10 font-semibold text-primary',
        SIZE_CLASSES[size],
        className
      )}
      aria-hidden={!name}
    >
      {initials}
    </div>
  );
}
