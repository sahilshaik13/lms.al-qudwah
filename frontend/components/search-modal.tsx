'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { MaterialIcon } from '@/components/lms/material-icon';
import { searchCourses } from '@/lib/data-api';
import { useAuth } from '@/lib/auth-context';
import type { Course } from '@/lib/types';
import { cn } from '@/lib/utils';

export function SearchModal() {
  const router = useRouter();
  const { isAuthenticated, user } = useAuth();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Course[]>([]);
  const [searching, setSearching] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen(true);
      }
    };
    const onOpenRequest = () => setOpen(true);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('lms:open-search', onOpenRequest);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('lms:open-search', onOpenRequest);
    };
  }, []);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setResults([]);
      setActiveIndex(0);
      return;
    }
    const timer = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    const term = query.trim();
    if (!term) {
      setResults([]);
      setSearching(false);
      return;
    }

    setSearching(true);
    const timer = window.setTimeout(() => {
      searchCourses(term)
        .then((courses) => setResults(courses.slice(0, 12)))
        .catch(() => setResults([]))
        .finally(() => setSearching(false));
    }, 250);

    return () => window.clearTimeout(timer);
  }, [query]);

  const navigateToCourse = useCallback(
    (course: Course) => {
      setOpen(false);
      if (isAuthenticated && user?.role === 'admin') {
        router.push(`/admin/courses/${course.id}/view`);
        return;
      }
      router.push(`/courses?enroll=${course.id}`);
    },
    [isAuthenticated, router, user?.role]
  );

  const onInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, Math.max(0, results.length - 1)));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (event.key === 'Enter' && results[activeIndex]) {
      event.preventDefault();
      navigateToCourse(results[activeIndex]);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-lg gap-0 overflow-hidden p-0 sm:max-w-xl">
        <DialogHeader className="sr-only">
          <DialogTitle>Search courses</DialogTitle>
        </DialogHeader>
        <div className="flex items-center gap-2 border-b border-border px-4 py-3">
          <MaterialIcon name="search" size={20} className="text-muted-foreground shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={onInputKeyDown}
            placeholder="Search courses…"
            className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            data-testid="global-search-input"
          />
          <kbd className="hidden sm:inline rounded border border-border px-1.5 py-0.5 text-[10px] text-muted-foreground">
            Esc
          </kbd>
        </div>
        <div className="max-h-80 overflow-y-auto p-2">
          {searching && (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">Searching…</p>
          )}
          {!searching && query.trim() && results.length === 0 && (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">No courses found</p>
          )}
          {!searching && !query.trim() && (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">
              Type to search the course catalog
            </p>
          )}
          {results.map((course, index) => (
            <button
              key={course.id}
              type="button"
              onClick={() => navigateToCourse(course)}
              className={cn(
                'flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left transition-colors',
                index === activeIndex
                  ? 'bg-primary/10 text-primary'
                  : 'hover:bg-muted/60'
              )}
            >
              <MaterialIcon name="menu_book" size={18} className="mt-0.5 shrink-0" />
              <span className="min-w-0">
                <span className="block text-sm font-medium line-clamp-1">{course.title}</span>
                {course.description && (
                  <span className="block text-xs text-muted-foreground line-clamp-1">
                    {course.description}
                  </span>
                )}
              </span>
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
