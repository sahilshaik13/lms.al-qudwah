import Link from 'next/link';
import { MaterialIcon } from '@/components/lms/material-icon';

interface ShellStatePanelProps {
  title: string;
  description?: string;
  icon?: string;
  tone?: 'default' | 'error' | 'success';
  actionHref?: string;
  actionLabel?: string;
}

/** Centered status card inside StudentShell / AdminShell. */
export function ShellStatePanel({
  title,
  description,
  icon = 'info',
  tone = 'default',
  actionHref,
  actionLabel,
}: ShellStatePanelProps) {
  const iconWrap = {
    default: 'bg-surface-variant/40 text-on-surface-variant',
    error: 'bg-destructive/10 text-destructive',
    success: 'bg-secondary-container/20 text-secondary',
  }[tone];

  return (
    <div className="bg-surface-container max-w-lg rounded-xl border border-surface-variant p-padding-card flex flex-col items-center gap-stack-md text-center">
      <div
        className={`flex h-14 w-14 items-center justify-center rounded-full ${iconWrap}`}
      >
        <MaterialIcon name={icon} filled={tone === 'success'} size={28} />
      </div>
      <div>
        <h3 className="font-text-xl text-text-xl font-semibold text-on-surface">{title}</h3>
        {description ? (
          <p className="mt-1 font-text-sm text-text-sm text-on-surface-variant">{description}</p>
        ) : null}
      </div>
      {actionHref && actionLabel ? (
        <Link
          href={actionHref}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-6 py-3 font-text-sm text-text-sm font-semibold text-on-primary transition-colors hover:bg-primary-fixed-dim"
        >
          {actionLabel}
          <MaterialIcon name="arrow_forward" size={18} />
        </Link>
      ) : null}
    </div>
  );
}
