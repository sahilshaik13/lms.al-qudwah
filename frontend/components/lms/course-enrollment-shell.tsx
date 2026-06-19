'use client';

import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { BrandLogo } from '@/components/lms/brand-logo';
import { MaterialIcon } from '@/components/lms/material-icon';
import { NotificationBell } from '@/components/notification-bell';
import { STITCH_IMAGES } from '@/lib/stitch-assets';
import { cn } from '@/lib/utils';

const MOBILE_NAV = [
  { href: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
  { href: '/courses', label: 'Courses', icon: 'menu_book' },
  { href: '/dashboard/certificates', label: 'Certificates', icon: 'local_library' },
  { href: '/settings', label: 'Settings', icon: 'settings' },
] as const;

interface CourseEnrollmentShellProps {
  children: React.ReactNode;
}

/** Stitch course_enrollment — top bar + mobile nav, no sidebar drawer */
export function CourseEnrollmentShell({ children }: CourseEnrollmentShellProps) {
  const pathname = usePathname();
  const { isAuthenticated, signOut } = useAuth();

  const isActive = (href: string) => {
    if (href === '/dashboard') return pathname === '/dashboard';
    if (href === '/courses') return pathname === '/courses' || pathname.startsWith('/courses/');
    if (href === '/dashboard/certificates') return pathname.startsWith('/dashboard/certificates');
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <div className="min-h-screen flex flex-col bg-background text-on-background pb-24 md:pb-0">
      <header className="fixed top-0 z-50 flex h-16 w-full items-center justify-between border-b border-surface-variant bg-surface/90 px-4 backdrop-blur-md md:px-margin-page">
        <BrandLogo href={isAuthenticated ? '/dashboard' : '/auth/login'} />

        <nav className="hidden items-center gap-8 md:flex">
          <Link
            href="/courses"
            className="font-text-sm text-text-sm text-on-surface-variant transition-colors hover:text-primary"
          >
            Courses
          </Link>
          {isAuthenticated ? (
            <>
              <Link
                href="/dashboard"
                className="font-text-sm text-text-sm text-on-surface-variant transition-colors hover:text-primary"
              >
                Dashboard
              </Link>
              <Link
                href="/settings"
                className="font-text-sm text-text-sm text-on-surface-variant transition-colors hover:text-primary"
              >
                Settings
              </Link>
            </>
          ) : (
            <>
              <Link
                href="/auth/login"
                className="font-text-sm text-text-sm text-on-surface-variant transition-colors hover:text-primary"
              >
                Login
              </Link>
              <Link
                href="/auth/signup"
                className="font-text-sm text-text-sm text-on-surface-variant transition-colors hover:text-primary"
              >
                Sign Up
              </Link>
            </>
          )}
        </nav>

        <div className="flex items-center gap-3">
          {isAuthenticated && <NotificationBell stitchStyle />}
          {isAuthenticated ? (
            <button
              type="button"
              onClick={() => void signOut()}
              className="hidden items-center gap-2 rounded-lg border border-surface-variant px-3 py-1.5 text-sm text-on-surface-variant transition-colors hover:bg-surface-container-high sm:flex"
            >
              <MaterialIcon name="logout" size={18} />
              Sign Out
            </button>
          ) : null}
          {isAuthenticated ? (
            <div className="relative h-8 w-8 overflow-hidden rounded-full border border-outline">
              <Image
                src={STITCH_IMAGES.studentAvatar}
                alt="Profile"
                fill
                className="object-cover"
                sizes="32px"
              />
            </div>
          ) : null}
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-grow px-4 pt-20 md:px-margin-page md:pt-24">
        {children}
      </main>

      {isAuthenticated && (
        <nav className="fixed bottom-0 z-50 flex h-20 w-full items-center justify-around rounded-t-xl border-t border-surface-variant bg-surface-container pb-safe md:hidden">
          {MOBILE_NAV.map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'flex w-16 flex-col items-center justify-center transition-all active:scale-90',
                  active
                    ? 'font-bold text-primary'
                    : 'text-on-surface-variant hover:text-primary-fixed-dim'
                )}
              >
                <MaterialIcon name={item.icon} filled={active} size={22} />
                <span className="mt-1 font-text-xs text-text-xs">{item.label}</span>
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}
