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
  const [dragY, setDragY] = useState(0);
  const [navHeight, setNavHeight] = useState(400);
  const navRef = useRef<HTMLElement>(null);
  const touchStartY = useRef<number | null>(null);
  const hasDragged = useRef(false);
  
  const compactItems = quickItems ?? items.slice(0, 4);

  useEffect(() => {
    setExpanded(false);
  }, [pathname]);

  useEffect(() => {
    if (!navRef.current) return;
    const observer = new ResizeObserver((entries) => {
      setNavHeight(entries[0].contentRect.height);
    });
    observer.observe(navRef.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!expanded) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setExpanded(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [expanded]);

  const toggleExpanded = useCallback(() => {
    if (hasDragged.current) return;
    setExpanded((open) => !open);
  }, []);

  const onTouchStart = (event: React.TouchEvent) => {
    if (event.touches.length === 1) {
      touchStartY.current = event.touches[0].clientY;
      setDragY(0);
      hasDragged.current = false;
    }
  };

  const onTouchMove = (event: React.TouchEvent) => {
    if (touchStartY.current === null) return;
    const currentY = event.touches[0].clientY;
    const deltaY = currentY - touchStartY.current;
    
    if (Math.abs(deltaY) > 5) {
      hasDragged.current = true;
    }

    if (expanded && deltaY > 0) {
      setDragY(deltaY);
    } else if (!expanded && deltaY < 0) {
      setDragY(deltaY);
    }
  };

  const onTouchEnd = () => {
    if (touchStartY.current === null) return;
    const finalDragY = dragY;
    
    if (!expanded && finalDragY < -SWIPE_THRESHOLD_PX) {
      setExpanded(true);
    } else if (expanded && finalDragY > SWIPE_THRESHOLD_PX) {
      setExpanded(false);
    }
    
    setDragY(0);
    touchStartY.current = null;

    setTimeout(() => {
      hasDragged.current = false;
    }, 50);
  };

  if (items.length === 0) return null;

  const maxDrag = Math.max(100, navHeight - 72); // 4.5rem = 72px
  let progress = expanded ? 1 : 0;
  if (hasDragged.current && dragY !== 0) {
    if (expanded) {
      progress = 1 - Math.min(1, Math.max(0, dragY / maxDrag));
    } else {
      progress = Math.min(1, Math.max(0, Math.abs(dragY) / maxDrag));
    }
  }

  const compactOpacity = Math.max(0, 1 - progress * 2);
  const expandedOpacity = Math.max(0, (progress - 0.5) * 2);
  const transitionClass = dragY !== 0 ? 'transition-none' : 'transition-opacity duration-300';

  return (
    <>
      {expanded && (
        <button
          type="button"
          className={cn(
            "md:hidden fixed inset-0 z-[45] bg-black/55 backdrop-blur-[2px] transition-opacity duration-300",
            dragY > 50 ? "opacity-50" : "opacity-100"
          )}
          aria-label="Close menu"
          onClick={() => setExpanded(false)}
        />
      )}

      <nav
        ref={navRef}
        className={cn(
          'md:hidden fixed bottom-0 left-0 right-0 z-50 flex flex-col touch-none',
          'rounded-t-2xl border-t border-surface-variant bg-surface-container shadow-[0_-8px_32px_rgba(0,0,0,0.45)]',
          'pb-safe h-[72dvh] max-h-[520px]'
        )}
        style={{
          transform: expanded 
            ? `translateY(clamp(0px, ${dragY}px, calc(100% - 4.5rem - env(safe-area-inset-bottom, 0px))))` 
            : `translateY(clamp(0px, calc(100% - 4.5rem - env(safe-area-inset-bottom, 0px) + ${dragY}px), calc(100% - 4.5rem - env(safe-area-inset-bottom, 0px))))`,
          transition: dragY !== 0 ? 'none' : 'transform 0.3s cubic-bezier(0.32, 0.72, 0, 1)'
        }}
        aria-label="Mobile navigation"
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
      >
        <button
          type="button"
          className="flex h-7 w-full shrink-0 items-center justify-center px-4 cursor-grab active:cursor-grabbing"
          onClick={toggleExpanded}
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

        <div id="mobile-nav-panel" className="relative min-h-0 flex-1 overflow-hidden">
          {/* COMPACT ITEMS */}
          <div 
            className={cn(
              "absolute top-0 left-0 right-0 h-[2.75rem] flex items-end justify-around px-1 pb-2.5", 
              transitionClass
            )}
            style={{ 
              opacity: compactOpacity, 
              pointerEvents: progress < 0.5 ? 'auto' : 'none' 
            }}
          >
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
                  onClick={(e) => {
                    if (hasDragged.current) e.preventDefault();
                  }}
                >
                  <MaterialIcon name={item.icon} filled={active} size={18} />
                  <span className="max-w-[4rem] truncate text-center text-[10px] leading-tight">
                    {item.label}
                  </span>
                </Link>
              );
            })}
          </div>

          {/* EXPANDED ITEMS */}
          <div 
            className={cn(
              "absolute inset-0 flex flex-col gap-0.5 overflow-y-auto px-2 pb-3", 
              transitionClass
            )}
            style={{ 
              opacity: expandedOpacity, 
              pointerEvents: progress > 0.5 ? 'auto' : 'none' 
            }}
          >
            <p className="px-2 pb-1 font-text-xs text-[10px] uppercase tracking-widest text-on-surface-variant">
              {menuTitle}
            </p>
            {items.map((item) => {
              const active = isActive(item.href, item.exact);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={(e) => {
                    if (hasDragged.current) e.preventDefault();
                    else setExpanded(false);
                  }}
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
        </div>
      </nav>
    </>
  );
}
