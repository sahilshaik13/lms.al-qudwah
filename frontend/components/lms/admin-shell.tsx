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

/** Nav from admin_dashboard_bilingual_premium/code.html — mapped to live routes */
type NavItem = {
  href: string;
  label: string;
  icon: string;
  exact?: boolean;
};

const NAV_ITEMS: NavItem[] = [
  { href: '/admin', label: 'Dashboard', icon: 'monitoring', exact: true },
  { href: '/admin/courses', label: 'Catalogue Manager', icon: 'edit_note' },
  { href: '/admin/create-course', label: 'Create Course', icon: 'add_circle' },
  { href: '/admin/archives', label: 'Archives', icon: 'inventory_2' },
  { href: '/admin/coupons', label: 'Coupons', icon: 'sell' },
  { href: '/admin/analytics', label: 'Financials', icon: 'payments' },
];

const MOBILE_NAV: NavItem[] = [
  { href: '/admin', label: 'Dashboard', icon: 'monitoring', exact: true },
  { href: '/admin/courses', label: 'Courses', icon: 'menu_book' },
  { href: '/admin/archives', label: 'Archives', icon: 'inventory_2' },
  { href: '/admin/analytics', label: 'Analytics', icon: 'payments' },
];

interface AdminShellProps {
  children: React.ReactNode;
  pageTitle?: string;
  activeNav?: string;
}

function isNavActive(pathname: string, href: string, exact?: boolean) {
  if (exact) return pathname === href;
  if (href === '/admin/courses') {
    return pathname === '/admin/courses' || pathname.startsWith('/admin/courses/');
  }
  if (href === '/admin/archives') {
    return pathname === '/admin/archives' || pathname.startsWith('/admin/archives/');
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** admin_dashboard_bilingual_premium layout — fixed sidebar, black canvas */
export function AdminShell({ children, pageTitle = 'Dashboard Overview', activeNav }: AdminShellProps) {
  const pathname = usePathname();
  const { user, signOut } = useAuth();

  const isActive = (href: string, exact?: boolean) => {
    if (activeNav) return activeNav === href;
    return isNavActive(pathname, href, exact);
  };

  const displayName = user?.full_name?.trim() || 'Admin';

  return (
    <div className="bg-black text-on-background min-h-screen flex overflow-hidden">
      {/* NavigationDrawer — full-height left sidebar */}
      <aside className="hidden md:flex flex-col bg-surface-container-low w-80 fixed left-0 top-0 bottom-0 z-50 border-r border-surface-variant py-stack-lg">
        <div className="px-margin-page pb-stack-md mb-stack-sm border-b border-surface-variant/60">
          <BrandLogo href="/admin" />
        </div>

        <nav className="flex-1 flex flex-col gap-1 px-2 py-stack-sm">
          {NAV_ITEMS.map((item) => {
            const active = isActive(item.href, item.exact);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'flex items-center gap-3 px-4 py-3 rounded-full mx-2 my-1 font-text-base text-text-base transition-colors',
                  active
                    ? 'bg-primary-container text-on-primary-container font-medium'
                    : 'text-on-surface-variant hover:bg-surface-variant'
                )}
              >
                <MaterialIcon name={item.icon} filled={active} size={22} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="px-margin-page pt-stack-md border-t border-surface-variant/60 space-y-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-surface-container-high border border-outline-variant overflow-hidden relative shrink-0">
              <Image
                src={STITCH_IMAGES.adminAvatar}
                alt={displayName}
                fill
                className="object-cover"
                sizes="40px"
              />
            </div>
            <div className="min-w-0">
              <h2 className="font-text-base text-text-base font-semibold text-on-surface">Admin Panel</h2>
              <p className="font-text-xs text-text-xs text-on-surface-variant">System Controller</p>
            </div>
          </div>
          <p className="font-text-mono text-text-xs text-outline-variant truncate" title={displayName}>
            {displayName}
          </p>
          <button
            type="button"
            onClick={() => void signOut()}
            className="w-full flex items-center gap-3 px-4 py-3 rounded-full text-on-surface-variant hover:bg-surface-variant hover:text-tertiary transition-colors font-text-base text-text-base"
            data-testid="admin-sign-out"
          >
            <MaterialIcon name="logout" size={22} />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main column */}
      <div className="flex-1 flex flex-col md:ml-80 min-h-screen w-full overflow-y-auto bg-black">
        <header className="bg-surface sticky top-0 z-40 border-b border-surface-variant flex justify-between items-center px-4 md:px-margin-page h-16 shrink-0">
          <div className="md:hidden font-text-mono text-text-xl text-primary tracking-tighter">
            Al-Qudwah
          </div>
          <h1 className="hidden md:block font-text-2xl text-text-2xl font-bold text-on-surface truncate">
            {pageTitle}
          </h1>
          <div className="flex items-center gap-3">
            <NotificationBell stitchStyle />
            <button
              type="button"
              onClick={() => void signOut()}
              className="hidden sm:flex items-center gap-2 rounded-lg border border-outline-variant px-3 py-1.5 font-text-sm text-text-sm text-on-surface-variant hover:border-primary hover:text-primary transition-colors"
            >
              <MaterialIcon name="logout" size={18} />
              Sign Out
            </button>
            <div className="w-8 h-8 rounded-full bg-surface-container overflow-hidden border border-outline-variant relative">
              <Image
                src={STITCH_IMAGES.adminAvatar}
                alt="Admin"
                fill
                className="object-cover"
                sizes="32px"
              />
            </div>
          </div>
        </header>

        <div className="flex-1 p-4 md:p-margin-page pb-24 md:pb-margin-page bg-black">{children}</div>
      </div>

      {/* Mobile bottom nav */}
      <nav className="md:hidden bg-surface-container fixed bottom-0 w-full z-50 rounded-t-xl border-t border-surface-variant flex justify-around items-center h-20 pb-safe">
        {MOBILE_NAV.map((item) => {
          const active = isActive(item.href, item.exact);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                'flex flex-col items-center justify-center active:scale-90 transition-all w-16',
                active ? 'text-primary font-bold' : 'text-on-surface-variant'
              )}
            >
              <MaterialIcon name={item.icon} filled={active} size={22} />
              <span className="font-text-xs text-text-xs mt-1">{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
