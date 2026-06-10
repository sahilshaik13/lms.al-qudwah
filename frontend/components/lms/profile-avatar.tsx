'use client';

import Image from 'next/image';
import { profileInitials, profileSvgToDataUrl } from '@/lib/profile-picture-svg';
import { STITCH_IMAGES } from '@/lib/stitch-assets';
import { cn } from '@/lib/utils';

type ProfileAvatarSize = 'xs' | 'sm' | 'md' | 'lg';

const SIZE_CLASSES: Record<ProfileAvatarSize, string> = {
  xs: 'size-7 text-[10px]',
  sm: 'size-8 text-[10px]',
  md: 'size-12 text-xs',
  lg: 'size-24 text-sm',
};

const PIXEL_SIZES: Record<ProfileAvatarSize, number> = {
  xs: 28,
  sm: 32,
  md: 48,
  lg: 96,
};

interface ProfileAvatarProps {
  name?: string | null;
  email?: string;
  profilePictureSvg?: string | null;
  size?: ProfileAvatarSize;
  className?: string;
  fallbackSrc?: string;
}

export function ProfileAvatar({
  name,
  email,
  profilePictureSvg,
  size = 'sm',
  className,
  fallbackSrc = STITCH_IMAGES.studentAvatar,
}: ProfileAvatarProps) {
  const svgUrl = profileSvgToDataUrl(profilePictureSvg);
  const initials = profileInitials(name, email);
  const pixel = PIXEL_SIZES[size];

  if (svgUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- user SVG data URL
      <img
        src={svgUrl}
        alt={name?.trim() || 'Profile'}
        width={pixel}
        height={pixel}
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
