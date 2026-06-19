'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { MaterialIcon } from '@/components/lms/material-icon';
import { cn } from '@/lib/utils';

export type MobileNavItem = {
  href: string;
  label: string;
  icon: string;
  exact?: boolean;
};

const SWIPE_THRESHOLD_PX = 36;

interface MobileBottomNavProps {
  items: readonly MobileNavItem[];
  /** Compact row when collapsed; defaults to first four items. */
  quickItems?: readonly MobileNavItem[];
  isActive: (href: string, exact?: boolean) => boolean;
  menuTitle?: string;
}

export function MobileBottomNav({
  items,
  quickItems,
  isActive,
  menuTitle = 'Menu',
}: MobileBottomNavProps) {
  const pathname = usePathname();
  const [expanded, setExpanded] = useState(false);
  const touchStartY = useRef<number | null>(null);
  const compactItems = quickItems ?? items.slice(0, 4);

  useEffect(() => {
    setExpanded(false);
  }, [pathname]);

  useEffect(() => {
    if (!expanded) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setExpanded(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [expanded]);

  const toggleExpanded = useCallback(() => {
    setExpanded((open) => !open);
  }, []);

  const onTouchStart = (event: React.TouchEvent) => {
    touchStartY.current = event.touches[0]?.clientY ?? null;
  };

  const onTouchEnd = (event: React.TouchEvent) => {
    if (touchStartY.current === null) return;
    const endY = event.changedTouches[0]?.clientY;
    if (endY == null) return;
    const deltaY = endY - touchStartY.current;
    if (!expanded && deltaY < -SWIPE_THRESHOLD_PX) {
      setExpanded(true);
    } else if (expanded && deltaY > SWIPE_THRESHOLD_PX) {
      setExpanded(false);
    }
    touchStartY.current = null;
  };

  if (items.length === 0) return null;

  return (
    <>
      {expanded ? (
        <button
          type="button"
          className="md:hidden fixed inset-0 z-[45] bg-black/55 backdrop-blur-[2px]"
          aria-label="Close menu"
          onClick={() => setExpanded(false)}
        />
      ) : null}

      <nav
        className={cn(
          'md:hidden fixed bottom-0 left-0 right-0 z-50 flex flex-col',
          'rounded-t-2xl border-t border-surface-variant bg-surface-container shadow-[0_-8px_32px_rgba(0,0,0,0.45)]',
          'pb-safe transition-[max-height] duration-300 ease-out',
          expanded ? 'max-h-[min(72dvh,520px)]' : 'max-h-[4.5rem]'
        )}
        aria-label="Mobile navigation"
      >
        <button
          type="button"
          className="flex h-7 w-full shrink-0 items-center justify-center px-4 cursor-grab active:cursor-grabbing"
          onClick={toggleExpanded}
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
          aria-expanded={expanded}
          aria-controls="mobile-nav-panel"
          aria-label={expanded ? 'Swipe down to collapse menu' : 'Swipe up for all menu options'}
          data-testid="mobile-nav-grabber"
        >
          <span
            className={cn(
              'rounded-full transition-all duration-200',
              expanded
                ? 'h-1 w-8 bg-on-surface-variant/50'
                : 'h-1 w-10 bg-primary/90 shadow-[0_0_6px_rgba(126,217,158,0.35)]'
            )}
            aria-hidden
          />
        </button>

        <div id="mobile-nav-panel" className="min-h-0 flex-1 overflow-hidden">
          {expanded ? (
            <div className="flex max-h-[calc(72dvh-3.5rem)] flex-col gap-0.5 overflow-y-auto px-2 pb-3">
              <p className="px-2 pb-1 font-text-xs text-[10px] uppercase tracking-widest text-on-surface-variant">
                {menuTitle}
              </p>
              {items.map((item) => {
                const active = isActive(item.href, item.exact);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setExpanded(false)}
                    className={cn(
                      'flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm transition-colors',
                      active
                        ? 'bg-primary-container text-on-primary-container'
                        : 'text-on-surface-variant hover:bg-surface-variant'
                    )}
                  >
                    <MaterialIcon name={item.icon} filled={active} size={18} />
                    <span className="font-medium">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className="flex items-end justify-around px-1 pb-2.5">
              {compactItems.map((item) => {
                const active = isActive(item.href, item.exact);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      'flex min-w-0 flex-1 flex-col items-center justify-end gap-0.5 rounded-md px-0.5 py-0.5 active:scale-95 transition-all',
                      active ? 'text-primary font-semibold' : 'text-on-surface-variant'
                    )}
                  >
                    <MaterialIcon name={item.icon} filled={active} size={18} />
                    <span className="max-w-[4rem] truncate text-center text-[10px] leading-tight">
                      {item.label}
                    </span>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </nav>
    </>
  );
}
