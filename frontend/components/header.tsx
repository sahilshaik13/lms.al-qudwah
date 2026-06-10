'use client';

import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';
import { Button } from '@/components/ui/button';
import { NotificationBell } from '@/components/notification-bell';
import { BrandLogo } from '@/components/lms/brand-logo';
import { MaterialIcon } from '@/components/lms/material-icon';

export function Header() {
  const { isAuthenticated, user, signOut } = useAuth();
  const isAdmin = user?.role === 'admin';

  const homeHref = !isAuthenticated
    ? '/auth/login'
    : isAdmin
      ? '/admin'
      : '/dashboard';

  return (
    <header className="sticky top-0 z-50 w-full border-b border-surface-variant bg-surface/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-screen-2xl items-center justify-between px-4 md:px-margin-page">
        <BrandLogo href={homeHref} />

        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event('lms:open-search'))}
          className="hidden lg:flex items-center gap-2 rounded-lg border border-surface-variant px-3 py-1.5 text-xs text-muted-foreground hover:border-primary hover:text-primary transition-colors"
          aria-label="Search courses"
        >
          <MaterialIcon name="search" size={16} />
          <span>Search</span>
          <kbd className="rounded border border-border px-1 text-[10px]">Ctrl K</kbd>
        </button>

        <nav className="hidden md:flex items-center gap-6">
          {isAdmin ? (
            <>
              <Link
                href="/admin/courses"
                className="text-sm text-muted-foreground hover:text-primary transition-colors"
              >
                Manage Courses
              </Link>
              <Link
                href="/admin/analytics"
                className="text-sm text-muted-foreground hover:text-primary transition-colors"
              >
                Analytics
              </Link>
              <Link
                href="/admin"
                className="text-sm text-muted-foreground hover:text-primary transition-colors"
              >
                Dashboard
              </Link>
            </>
          ) : (
            <>
              <Link
                href="/courses"
                className="text-sm text-muted-foreground hover:text-primary transition-colors"
              >
                Courses
              </Link>
              {isAuthenticated && (
                <Link
                  href="/dashboard"
                  className="text-sm text-muted-foreground hover:text-primary transition-colors"
                >
                  Dashboard
                </Link>
              )}
            </>
          )}

          {isAuthenticated && isAdmin && (
            <Link
              href="/courses?preview=1"
              className="text-sm text-muted-foreground hover:text-primary transition-colors"
            >
              Catalog Preview
            </Link>
          )}

          {isAuthenticated && (
            <Link
              href="/settings"
              className="text-sm text-muted-foreground hover:text-primary transition-colors"
            >
              Settings
            </Link>
          )}
        </nav>

        <div className="flex items-center gap-2">
          {isAuthenticated ? (
            <>
              <NotificationBell />
              <span className="text-sm text-muted-foreground hidden lg:inline max-w-[180px] truncate">
                {user?.email}
              </span>
              <Button
                onClick={() => void signOut()}
                variant="outline"
                size="sm"
                className="border-outline-variant hover:border-primary hover:text-primary"
                data-testid="sign-out-button"
              >
                <MaterialIcon name="logout" size={18} className="mr-1.5" />
                Sign Out
              </Button>
            </>
          ) : (
            <>
              <Button asChild variant="ghost" size="sm" className="text-muted-foreground">
                <Link href="/auth/login">Login</Link>
              </Button>
              <Button asChild size="sm" className="bg-primary text-primary-foreground hover:bg-primary-fixed-dim">
                <Link href="/auth/signup">Sign Up</Link>
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
