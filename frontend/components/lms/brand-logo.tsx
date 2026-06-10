import Link from 'next/link';
import { MaterialIcon } from '@/components/lms/material-icon';
import { cn } from '@/lib/utils';

interface BrandLogoProps {
  href?: string;
  className?: string;
  showIcon?: boolean;
}

/** Matches stitch: auto_awesome + font-text-mono text-text-xl */
export function BrandLogo({ href = '/', className, showIcon = true }: BrandLogoProps) {
  const content = (
    <div className={cn('flex items-center gap-stack-sm', className)}>
      {showIcon && (
        <MaterialIcon name="auto_awesome" filled className="text-primary" size={24} />
      )}
      <h1 className="font-text-mono text-text-xl text-primary tracking-tighter">
        Al-Qudwah
      </h1>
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
