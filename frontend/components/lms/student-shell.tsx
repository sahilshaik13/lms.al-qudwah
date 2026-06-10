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
import { useLearningStreak } from '@/hooks/use-learning-streak';

/** Nav labels/icons from student_dashboard_bilingual_premium/code.html */
const NAV_ITEMS = [
  { href: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
  { href: '/courses', label: 'Courses', icon: 'menu_book' },
  { href: '/dashboard/certificates', label: 'Library', icon: 'local_library' },
  { href: '/settings', label: 'Settings', icon: 'settings' },
] as const;

interface StudentShellProps {
  children: React.ReactNode;
  activeNav?: string;
}

export function StudentShell({ children, activeNav }: StudentShellProps) {
  const pathname = usePathname();
  const { user, signOut } = useAuth();

  const isActive = (href: string) => {
    if (activeNav) return activeNav === href;
    if (href === '/dashboard') return pathname === '/dashboard';
    if (href === '/courses') return pathname === '/courses' || pathname.startsWith('/courses/');
    if (href === '/dashboard/certificates') return pathname.startsWith('/dashboard/certificates');
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const displayName = user?.full_name?.trim() || 'Student';
  const { streak } = useLearningStreak();

  return (
    <div className="bg-black text-on-background min-h-screen pb-24 md:pb-0 flex flex-col">
      {/* TopAppBar — stitch student_dashboard */}
      <header className="bg-surface fixed top-0 w-full z-50 border-b border-surface-variant flex justify-between items-center px-4 md:px-margin-page h-16">
        <BrandLogo href="/dashboard" />
        <div className="flex items-center gap-stack-md">
          {streak && streak.current_streak > 0 && (
            <span
              className="hidden sm:inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-200"
              title={`Longest streak: ${streak.longest_streak} days`}
              data-testid="learning-streak-badge"
            >
              <MaterialIcon name="local_fire_department" size={16} className="text-amber-400" />
              {streak.current_streak}
            </span>
          )}
          <NotificationBell stitchStyle />
          <button
            type="button"
            onClick={() => void signOut()}
            className="hidden sm:flex items-center gap-2 rounded-lg border border-outline-variant px-3 py-1.5 font-text-sm text-text-sm text-on-surface-variant hover:border-primary hover:text-primary transition-colors"
            data-testid="sign-out-button"
          >
            <MaterialIcon name="logout" size={18} />
            Sign Out
          </button>
          <button
            type="button"
            onClick={() => void signOut()}
            className="sm:hidden p-2 rounded-full text-on-surface-variant hover:bg-surface-container-high hover:text-primary transition-colors"
            aria-label="Sign out"
            data-testid="sign-out-button-mobile"
          >
            <MaterialIcon name="logout" size={22} />
          </button>
          <div className="w-8 h-8 rounded-full overflow-hidden border border-outline-variant relative">
            <Image
              src={STITCH_IMAGES.studentAvatar}
              alt="Student profile"
              fill
              className="object-cover"
              sizes="32px"
            />
          </div>
        </div>
      </header>

      <div className="flex flex-1 pt-16 h-full">
        {/* NavigationDrawer — w-80, stitch markup */}
        <aside className="hidden md:flex flex-col py-stack-lg bg-surface-container-low w-80 fixed left-0 top-16 bottom-0 z-40 border-r border-surface-variant shadow-xl transition-all duration-200 ease-in-out overflow-y-auto">
          <div className="px-6 pb-stack-md mb-stack-sm border-b border-surface-variant/60">
            <BrandLogo href="/dashboard" />
          </div>

          <nav className="flex flex-col gap-1 w-full flex-1 px-2 py-stack-sm">
            {NAV_ITEMS.map((item) => {
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    'rounded-full mx-2 my-1 px-4 py-3 flex items-center gap-3 font-text-base text-text-base transition-all duration-200 ease-in-out',
                    active
                      ? 'bg-primary-container text-on-primary-container'
                      : 'text-on-surface-variant hover:bg-surface-variant'
                  )}
                >
                  <MaterialIcon name={item.icon} filled={active} size={22} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="px-6 pt-stack-md border-t border-surface-variant/60 space-y-3">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-full overflow-hidden border border-primary relative shrink-0">
                <Image
                  src={STITCH_IMAGES.sidebarAvatar}
                  alt={displayName}
                  fill
                  className="object-cover"
                  sizes="48px"
                />
              </div>
              <div className="min-w-0">
                <h2 className="font-text-base text-text-base font-semibold text-primary truncate">
                  {displayName}
                </h2>
                <p className="font-text-sm text-text-sm text-on-surface-variant">Student Portal</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void signOut()}
              className="w-full rounded-full px-4 py-3 flex items-center gap-3 font-text-base text-text-base text-on-surface-variant hover:bg-surface-variant hover:text-tertiary transition-colors"
              data-testid="sign-out-sidebar"
            >
              <MaterialIcon name="logout" size={22} />
              <span>Sign Out</span>
            </button>
          </div>
        </aside>

        <main className="flex-1 px-4 md:px-margin-page py-stack-lg md:ml-80 w-full overflow-x-hidden bg-black">
          {children}
        </main>
      </div>

      {/* BottomNavBar — mobile, stitch */}
      <nav className="md:hidden bg-surface-container fixed bottom-0 w-full z-50 rounded-t-xl border-t border-surface-variant flex justify-around items-center h-20 pb-safe">
        {NAV_ITEMS.map((item) => {
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                'flex flex-col items-center justify-center active:scale-90 transition-all w-16',
                active
                  ? 'text-primary font-bold'
                  : 'text-on-surface-variant hover:text-primary-fixed-dim'
              )}
            >
              <MaterialIcon name={item.icon} filled={active} size={22} />
              <span className="font-text-xs text-text-xs mt-1">{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Footer — stitch */}
      <footer className="bg-surface-container-lowest w-full py-stack-lg border-t border-outline-variant hidden md:flex flex-col md:flex-row justify-between items-center px-margin-page gap-gutter-grid md:ml-80 z-10 relative">
        <div className="font-text-mono text-text-lg text-primary">
          © {new Date().getFullYear()} Al-Qudwah. Premium Islamic Education.
        </div>
        <div className="flex gap-4">
          {['Privacy Policy', 'Terms of Service', 'Faculty', 'Contact Us'].map((label) => (
            <span
              key={label}
              className="font-text-sm text-text-sm text-on-surface-variant hover:text-primary underline transition-all cursor-pointer"
            >
              {label}
            </span>
          ))}
        </div>
      </footer>
    </div>
  );
}
