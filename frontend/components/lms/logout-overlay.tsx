'use client';

import { MaterialIcon } from '@/components/lms/material-icon';
import { useAuth } from '@/lib/auth-context';

export function LogoutOverlay() {
  const { isLoggingOut } = useAuth();

  if (!isLoggingOut) return null;

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center p-6 animate-in fade-in duration-200"
      role="alertdialog"
      aria-modal="true"
      aria-busy="true"
      aria-label="Logging out"
    >
      {/* Depth layers — glass stack on Z */}
      <div className="absolute inset-0 bg-black/50 backdrop-blur-[3px]" aria-hidden />
      <div className="absolute inset-0 bg-gradient-to-b from-primary/[0.06] via-transparent to-black/30" aria-hidden />

      <div className="relative w-full max-w-sm animate-in zoom-in-95 slide-in-from-bottom-2 duration-300">
        <div className="glass-overlay absolute -inset-px rounded-2xl border border-outline-variant/80 shadow-[0_0_0_1px_rgba(126,217,158,0.08)]" />
        <div className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-surface-container-high/75 px-8 py-10 text-center shadow-[0_24px_80px_rgba(0,0,0,0.55),0_0_40px_rgba(126,217,158,0.12)] backdrop-blur-xl">
          <div
            className="pointer-events-none absolute -top-16 left-1/2 h-32 w-32 -translate-x-1/2 rounded-full bg-primary/20 blur-3xl"
            aria-hidden
          />

          <div className="relative mx-auto mb-5 flex size-14 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
            <MaterialIcon
              name="logout"
              size={28}
              className="text-primary animate-pulse"
            />
          </div>

          <h2 className="font-display text-lg font-semibold tracking-tight text-on-surface">
            Logging out
          </h2>
          <p className="mt-1.5 text-sm text-on-surface-variant">
            Securing your session…
          </p>

          <div className="mx-auto mt-6 h-1 w-28 overflow-hidden rounded-full bg-surface-variant/80">
            <div className="h-full w-1/2 animate-[logout-shimmer_1.1s_ease-in-out_infinite] rounded-full bg-gradient-to-r from-transparent via-primary to-transparent" />
          </div>
        </div>
      </div>
    </div>
  );
}
