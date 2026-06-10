'use client';

import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { MaterialIcon } from '@/components/lms/material-icon';
import { NotificationBell } from '@/components/notification-bell';
import { STITCH_IMAGES } from '@/lib/stitch-assets';
import { cn } from '@/lib/utils';

const STUDENT_NAV = [
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/courses', label: 'Courses' },
  { href: '/dashboard/certificates', label: 'Library' },
  { href: '/settings', label: 'Settings' },
] as const;

const ADMIN_NAV = [
  { href: '/admin', label: 'Dashboard' },
  { href: '/admin/courses', label: 'Courses' },
  { href: '/admin/analytics', label: 'Analytics' },
  { href: '/settings', label: 'Settings' },
] as const;

export type CatalogShellMode = 'student' | 'admin';

interface CatalogShellProps {
  children: React.ReactNode;
  mode?: CatalogShellMode;
}

function isNavActive(pathname: string, href: string) {
  if (href === '/courses') {
    return pathname === '/courses' || pathname.startsWith('/courses/');
  }
  if (href === '/admin/courses') {
    return pathname === '/admin/courses' || pathname.startsWith('/admin/courses/');
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Layout from course_catalog_bilingual_premium/code.html */
export function CatalogShell({ children, mode = 'student' }: CatalogShellProps) {
  const pathname = usePathname();
  const nav = mode === 'admin' ? ADMIN_NAV : STUDENT_NAV;
  const mobileNav =
    mode === 'admin'
      ? [
          { href: '/admin', label: 'Dashboard', icon: 'dashboard' },
          { href: '/admin/courses', label: 'Courses', icon: 'menu_book' },
          { href: '/admin/analytics', label: 'Analytics', icon: 'monitoring' },
          { href: '/settings', label: 'Settings', icon: 'settings' },
        ]
      : [
          { href: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
          { href: '/courses', label: 'Courses', icon: 'menu_book' },
          { href: '/dashboard/certificates', label: 'Library', icon: 'local_library' },
          { href: '/settings', label: 'Settings', icon: 'settings' },
        ];

  return (
    <div className="bg-background text-on-background min-h-screen flex flex-col font-text-base">
      <header className="bg-surface text-primary font-text-xl fixed top-0 w-full z-50 border-b border-surface-variant flex justify-between items-center px-4 md:px-margin-page h-16">
        <div className="flex items-center gap-4 min-w-[140px]">
          <div className="font-text-mono text-text-xl text-primary tracking-tighter">
            Al-Qudwah
          </div>
        </div>

        <div className="hidden md:flex gap-6 items-center flex-1 justify-center">
          {nav.map((item) => {
            const active = isNavActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'hover:bg-surface-container-high transition-colors px-3 py-2 rounded-lg font-text-sm text-text-sm',
                  active
                    ? 'text-primary font-bold'
                    : 'text-on-surface-variant'
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </div>

        <div className="flex items-center gap-4 min-w-[140px] justify-end">
          <NotificationBell stitchStyle />
          <div className="w-8 h-8 rounded-full bg-surface-container-high overflow-hidden border border-outline-variant relative">
            <Image
              src={STITCH_IMAGES.studentAvatar}
              alt="Profile"
              fill
              className="object-cover"
              sizes="32px"
            />
          </div>
        </div>
      </header>

      <div className="flex-1 mt-16 pb-24 md:pb-8">{children}</div>

      <nav className="md:hidden bg-surface-container text-primary font-text-xs fixed bottom-0 w-full z-50 rounded-t-xl border-t border-surface-variant flex justify-around items-center h-20 pb-safe">
        {mobileNav.map((item) => {
          const active = isNavActive(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                'flex flex-col items-center justify-center active:scale-90 transition-all',
                active ? 'text-primary font-bold' : 'text-on-surface-variant'
              )}
            >
              <MaterialIcon name={item.icon} filled={active} size={22} className="mb-1" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <footer className="bg-surface-container-lowest text-secondary font-text-sm hidden md:flex flex-col md:flex-row justify-between items-center px-margin-page py-stack-lg border-t border-outline-variant gap-gutter-grid">
        <div className="font-text-mono text-text-lg text-primary">Al-Qudwah</div>
        <div className="flex gap-6">
          {['Privacy Policy', 'Terms of Service', 'Faculty', 'Contact Us'].map((l) => (
            <span
              key={l}
              className="text-on-surface-variant hover:text-primary underline transition-all cursor-pointer"
            >
              {l}
            </span>
          ))}
        </div>
        <div className="text-on-surface-variant">
          © {new Date().getFullYear()} Al-Qudwah. Premium Islamic Education.
        </div>
      </footer>
    </div>
  );
}
