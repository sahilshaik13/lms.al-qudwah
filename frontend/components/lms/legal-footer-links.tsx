'use client';

import Link from 'next/link';

const LINKS = [
  { href: '/privacy', label: 'Privacy' },
  { href: '/terms', label: 'Terms' },
  { href: '/cookies', label: 'Cookies' },
] as const;

export function LegalFooterLinks({ className = '' }: { className?: string }) {
  return (
    <div className={`flex shrink-0 flex-wrap items-center justify-end gap-x-3 gap-y-1 ${className}`}>
      {LINKS.map((link) => (
        <Link
          key={link.href}
          href={link.href}
          className="text-on-surface-variant transition-colors hover:text-primary"
        >
          {link.label}
        </Link>
      ))}
      <button
        type="button"
        data-open-cookie-preferences
        className="text-on-surface-variant transition-colors hover:text-primary"
      >
        Cookie preferences
      </button>
    </div>
  );
}
