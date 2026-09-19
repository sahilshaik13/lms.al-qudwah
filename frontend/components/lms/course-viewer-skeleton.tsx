'use client';

import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

const VIDEO_PLAYER_HEIGHT =
  'h-[320px] sm:h-[420px] md:h-[500px] lg:h-[min(58vh,580px)] xl:h-[min(62vh,640px)]';
const SIDEBAR_HEIGHT =
  'max-h-52 sm:max-h-none sm:min-h-[420px] md:min-h-[500px] lg:min-h-0 lg:h-[min(58vh,580px)] xl:h-[min(62vh,640px)]';

function Block({ className }: { className?: string }) {
  return (
    <Skeleton
      className={cn('bg-surface-variant/35 border-0', className)}
    />
  );
}

export function VideoPlayerSkeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'relative h-full w-full overflow-hidden bg-surface-container-highest',
        className
      )}
      aria-busy
      aria-label="Loading video"
    >
      <div className="absolute inset-0 bg-gradient-to-br from-surface-container-highest via-surface-container to-surface-container-low animate-pulse" />
      <div className="absolute inset-0 flex items-center justify-center">
        <Block className="h-14 w-14 rounded-full bg-surface-variant/50" />
      </div>
      <div className="absolute inset-x-0 bottom-0 space-y-2 bg-gradient-to-t from-black/70 to-transparent px-4 pb-4 pt-10">
        <Block className="h-1 w-full rounded-full" />
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Block className="h-8 w-8 rounded-full" />
            <Block className="h-8 w-8 rounded-full" />
            <Block className="h-8 w-8 rounded-full" />
          </div>
          <Block className="h-4 w-16 rounded" />
          <Block className="h-8 w-8 rounded-full" />
        </div>
      </div>
    </div>
  );
}

function CurriculumSidebarSkeleton({
  showProgress,
  className,
}: {
  showProgress?: boolean;
  className?: string;
}) {
  return (
    <aside
      className={cn(
        'flex flex-col min-h-0 border-surface-variant bg-surface-container-low',
        className
      )}
    >
      <div className="shrink-0 border-b border-surface-variant px-5 py-4 space-y-2">
        <Block className="h-3 w-20" />
        <Block className="h-5 w-full max-w-[12rem]" />
        {showProgress && (
          <div className="mt-3 space-y-2">
            <Block className="h-3 w-32" />
            <Block className="h-1.5 w-full rounded-full" />
          </div>
        )}
      </div>
      <div className="flex-1 min-h-0 overflow-hidden px-4 py-4 space-y-5">
        {[0, 1].map((module) => (
          <div key={module} className="space-y-2.5">
            <Block className="h-4 w-28" />
            <div className="space-y-2 pl-1">
              {[0, 1].map((lesson) => (
                <div key={lesson} className="space-y-1">
                  <div className="flex items-center gap-3 rounded-lg px-2 py-2">
                    <Block className="h-4 w-4 shrink-0 rounded-full" />
                    <Block className="h-3.5 flex-1 max-w-[9rem]" />
                  </div>
                  <div className="ml-4 border-l border-surface-variant/50 pl-3 space-y-1">
                    {[0, 1, 2].map((seg) => (
                      <div key={seg} className="flex items-center gap-2 py-0.5">
                        <Block className="h-2.5 w-8" />
                        <Block className="h-2.5 flex-1 max-w-[6rem]" />
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </aside>
  );
}

interface CourseViewerSkeletonProps {
  mode?: 'student' | 'admin';
}

export function CourseViewerSkeleton({ mode = 'student' }: CourseViewerSkeletonProps) {
  return (
    <div className="min-h-screen bg-background text-on-surface flex flex-col" aria-busy>
      <header className="fixed top-0 w-full z-50 bg-surface/90 backdrop-blur-md border-b border-surface-variant flex items-center justify-between h-14 px-4 md:px-6">
        <Block className="h-9 w-9 rounded-full shrink-0" />
        <Block className="h-4 w-40 max-w-[50vw]" />
        <Block className="h-8 w-16 rounded-md shrink-0" />
      </header>

      <div className="flex-1 pt-20 md:pt-24 pb-8 px-3 sm:px-5 md:px-6 lg:px-8 overflow-y-auto">
        <div className="w-full max-w-[100rem] mx-auto space-y-8">
          <div className="rounded-2xl border border-surface-variant bg-surface-container-low overflow-hidden">
            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_17rem] xl:grid-cols-[minmax(0,1fr)_18rem] lg:items-stretch">
              <div className={cn('relative min-w-0', VIDEO_PLAYER_HEIGHT)}>
                <VideoPlayerSkeleton className="h-full" />
              </div>
              <CurriculumSidebarSkeleton
                showProgress={mode === 'student'}
                className={cn(
                  'w-full border-t lg:border-t-0 lg:border-l self-stretch',
                  SIDEBAR_HEIGHT
                )}
              />
            </div>

            <div className="border-t border-surface-variant px-5 py-5 md:px-7 md:py-6 space-y-5">
              <div className="space-y-2">
                <Block className="h-4 w-24" />
                <Block className="h-6 w-full max-w-md" />
              </div>

              {mode === 'student' && (
                <div className="flex flex-wrap items-center gap-4">
                  <Block className="h-9 w-32 rounded-lg" />
                  <Block className="h-4 w-40" />
                </div>
              )}

              <div className="flex gap-8 border-b border-surface-variant pb-3">
                {['Overview', 'Resources', 'Notes', 'Quiz'].map((tab) => (
                  <Block key={tab} className="h-4 w-16" />
                ))}
              </div>

              <div className="space-y-3 pt-1">
                <Block className="h-4 w-full" />
                <Block className="h-4 w-[92%]" />
                <Block className="h-4 w-[78%]" />
                <Block className="h-4 w-[85%]" />
              </div>
            </div>
          </div>

          {mode === 'admin' && (
            <div className="space-y-4 pt-4 border-t border-surface-variant">
              <Block className="h-5 w-48" />
              <Block className="h-40 w-full rounded-xl" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
