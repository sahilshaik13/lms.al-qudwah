import Image from 'next/image';
import Link from 'next/link';
import { cn } from '@/lib/utils';

interface BrandLogoProps {
  href?: string;
  className?: string;
  size?: 'nav' | 'auth';
}

const SIZE_CLASSES = {
  nav: 'h-8 w-auto max-w-[9.5rem] sm:h-9 sm:max-w-[11.5rem]',
  auth: 'h-10 w-auto max-w-[12rem] sm:h-11 sm:max-w-[14rem]',
};

/** Shared Al-Qudwah wordmark used across LMS shells and auth. */
export function BrandLogo({ href = '/', className, size = 'nav' }: BrandLogoProps) {
  const content = (
    <div className={cn('flex items-center', className)}>
      <Image
        src="/al-qudwah-logo.png"
        alt="Al-Qudwah"
        width={1983}
        height={793}
        className={cn('object-contain object-left', SIZE_CLASSES[size])}
        priority
      />
    </div>
  );

  if (href) {
    return (
      <Link href={href} className="hover:opacity-90 transition-opacity">
        {content}
      </Link>
    );
  }

  return content;
}
