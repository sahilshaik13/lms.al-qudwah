'use client';

import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';
import { Button } from '@/components/ui/button';

export function Header() {
  const { isAuthenticated, user, signOut } = useAuth();
  const isAdmin = user?.role === 'admin';

  const homeHref = !isAuthenticated
    ? '/auth/login'
    : isAdmin
      ? '/admin'
      : '/dashboard';

  return (
    <header className="sticky top-0 z-50 w-full border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="container mx-auto flex h-14 max-w-screen-2xl items-center justify-between px-4">
        <Link href={homeHref} className="flex items-center gap-2 font-bold text-xl">
          <div className="bg-gradient-to-r from-blue-600 to-cyan-600 text-white rounded-lg px-3 py-1">
            lms.al-qudwah
          </div>
        </Link>

        <nav className="flex items-center gap-6">
          {isAdmin ? (
            <>
              <Link
                href="/admin/courses"
                className="text-sm font-medium hover:text-primary transition-colors"
              >
                Manage Courses
              </Link>
              <Link
                href="/admin/analytics"
                className="text-sm font-medium hover:text-primary transition-colors"
              >
                Analytics
              </Link>
              <Link href="/admin" className="text-sm font-medium hover:text-primary transition-colors">
                Dashboard
              </Link>
            </>
          ) : (
            <>
              <Link href="/courses" className="text-sm font-medium hover:text-primary transition-colors">
                Courses
              </Link>
              {isAuthenticated && (
                <Link href="/dashboard" className="text-sm font-medium hover:text-primary transition-colors">
                  Dashboard
                </Link>
              )}
            </>
          )}

          {isAuthenticated && isAdmin && (
            <Link href="/courses?preview=1" className="text-sm font-medium text-muted-foreground hover:text-primary transition-colors">
              Catalog Preview
            </Link>
          )}

          {isAuthenticated && (
            <Link href="/settings" className="text-sm font-medium hover:text-primary transition-colors">
              Settings
            </Link>
          )}
        </nav>

        <div className="flex items-center gap-2">
          {isAuthenticated ? (
            <>
              <span className="text-sm text-muted-foreground">{user?.email}</span>
              <Button
                onClick={signOut}
                variant="outline"
                size="sm"
                data-testid="sign-out-button"
              >
                Sign Out
              </Button>
            </>
          ) : (
            <>
              <Button asChild variant="ghost" size="sm">
                <Link href="/auth/login">Login</Link>
              </Button>
              <Button asChild size="sm">
                <Link href="/auth/signup">Sign Up</Link>
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
