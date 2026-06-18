'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { BrandLogo } from '@/components/lms/brand-logo';
import { MaterialIcon } from '@/components/lms/material-icon';
import { ProfileAvatar } from '@/components/lms/profile-avatar';
import { resolveDisplayName } from '@/lib/profile-picture-svg';
import { NotificationBell } from '@/components/notification-bell';
import { cn } from '@/lib/utils';
import { useLearningStreak } from '@/hooks/use-learning-streak';
import { useResolvedProfileAvatar } from '@/hooks/use-resolved-profile-avatar';
import { LegalFooterLinks } from '@/components/lms/legal-footer-links';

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
  const { user, isAuthenticated, signOut } = useAuth();
  const isGuest = !isAuthenticated || !user;

  const isActive = (href: string) => {
    if (activeNav) return activeNav === href;
    if (href === '/dashboard') return pathname === '/dashboard';
    if (href === '/courses') return pathname === '/courses' || pathname.startsWith('/courses/');
    if (href === '/dashboard/certificates') {
      return (
        pathname.startsWith('/dashboard/certificates') ||
        pathname.startsWith('/certificates/verify')
      );
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const displayName = isGuest ? 'Guest' : resolveDisplayName(user?.full_name, user?.email);
  const roleLabel = isGuest ? 'Visitor' : user?.role === 'admin' ? 'Admin' : 'Student';
  const { streak } = useLearningStreak();
  const homeHref = isGuest ? '/courses' : '/dashboard';
  const { profilePictureSvg, profilePictureUrl } = useResolvedProfileAvatar(isGuest ? null : user);

  return (
    <div className="bg-black text-on-background min-h-screen pb-24 md:pb-0 flex flex-col">
      {/* TopAppBar — stitch student_dashboard */}
      <header className="bg-surface fixed top-0 w-full z-50 border-b border-surface-variant flex justify-between items-center px-4 md:px-margin-page h-16">
        <BrandLogo href={homeHref} />
        <div className="flex items-center gap-stack-md">
          {!isGuest && streak && streak.current_streak > 0 && (
            <span
              className="hidden sm:inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-200"
              title={`Longest streak: ${streak.longest_streak} days`}
              data-testid="learning-streak-badge"
            >
              <MaterialIcon name="local_fire_department" size={16} className="text-amber-400" />
              {streak.current_streak}
            </span>
          )}
          {!isGuest && <NotificationBell stitchStyle />}
          {isGuest ? (
            <Link
              href="/auth/login"
              className="inline-flex items-center gap-2 rounded-lg border border-outline-variant px-3 py-1.5 font-text-sm text-text-sm text-on-surface-variant transition-colors hover:border-primary hover:text-primary"
            >
              <MaterialIcon name="login" size={18} />
              Sign In
            </Link>
          ) : (
            <>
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
            </>
          )}
          <ProfileAvatar
            name={isGuest ? 'Guest' : displayName}
            email={user?.email}
            profilePictureSvg={profilePictureSvg}
            profilePictureUrl={profilePictureUrl}
            size="sm"
          />
        </div>
      </header>

      <div className="flex flex-1 pt-16 h-full">
        {/* NavigationDrawer — w-80, stitch markup */}
        <aside className="hidden md:flex flex-col bg-surface-container-low w-80 fixed left-0 top-16 bottom-0 z-40 border-r border-surface-variant shadow-xl transition-all duration-200 ease-in-out overflow-y-auto">
          <nav className="flex flex-col gap-1 w-full flex-1 px-2 py-3">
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

          <div className="mt-auto border-t border-surface-variant/60 px-3 py-2">
            <div className="flex items-center gap-2">
              <ProfileAvatar
                name={displayName}
                email={user?.email}
                profilePictureSvg={profilePictureSvg}
                profilePictureUrl={profilePictureUrl}
                size="xs"
                className="border-primary/40"
              />
              <div className="min-w-0 flex-1 leading-tight">
                <p className="truncate text-xs font-semibold text-on-surface" title={displayName}>
                  {displayName}
                </p>
                <p className="truncate text-[10px] text-on-surface-variant">{roleLabel}</p>
              </div>
              {isGuest ? (
                <Link
                  href="/auth/login"
                  className="flex size-7 shrink-0 items-center justify-center rounded-md text-on-surface-variant transition-colors hover:bg-surface-variant hover:text-primary"
                  aria-label="Sign in"
                >
                  <MaterialIcon name="login" size={16} />
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => void signOut()}
                  className="flex size-7 shrink-0 items-center justify-center rounded-md text-on-surface-variant transition-colors hover:bg-surface-variant hover:text-primary"
                  aria-label="Sign out"
                  data-testid="sign-out-sidebar"
                >
                  <MaterialIcon name="logout" size={16} />
                </button>
              )}
            </div>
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

      <footer className="relative z-10 hidden w-full items-center justify-between gap-3 border-t border-outline-variant bg-surface-container-lowest px-4 py-2 text-[11px] md:ml-80 md:flex md:px-6">
        <span className="shrink-0 font-text-mono uppercase tracking-wide text-primary">
          © {new Date().getFullYear()} Al-Qudwah
        </span>
        <LegalFooterLinks />
      </footer>
    </div>
  );
}
