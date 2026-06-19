'use client';

import { useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

type ActionButtonVariant = 'primary' | 'secondary' | 'outline';

/** Green hover with readable black label — use on card/footer actions. */
export const GREEN_BUTTON_HOVER =
  'hover:bg-primary hover:!text-black hover:border-primary transition-colors active:scale-[0.98]';

const variantClasses: Record<ActionButtonVariant, string> = {
  primary:
    'bg-primary !text-black hover:bg-primary-fixed-dim hover:!text-black border border-transparent',
  secondary:
    'bg-surface-container border border-surface-variant text-on-surface hover:bg-primary hover:!text-black hover:border-primary',
  outline:
    'border border-[#262626] text-on-surface-variant hover:bg-primary hover:!text-black hover:border-primary',
};

const sharedButtonMotion = 'transition-all duration-200 active:scale-[0.98]';

interface ActionButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  loading?: boolean;
  loadingText?: string;
  variant?: ActionButtonVariant;
  children: ReactNode;
}

export function ActionButton({
  loading = false,
  loadingText,
  variant = 'primary',
  children,
  disabled,
  className,
  ...props
}: ActionButtonProps) {
  return (
    <button
      type="button"
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center gap-2 font-semibold disabled:opacity-60 disabled:pointer-events-none',
        sharedButtonMotion,
        variantClasses[variant],
        className
      )}
      {...props}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden />}
      {loading ? loadingText ?? 'Loading…' : children}
    </button>
  );
}

interface NavActionButtonProps {
  href: string;
  label: string;
  variant?: ActionButtonVariant;
  className?: string;
}

export function NavActionButton({
  href,
  label,
  variant = 'primary',
  className,
}: NavActionButtonProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  return (
    <ActionButton
      variant={variant}
      loading={loading}
      loadingText="Loading…"
      className={className}
      onClick={() => {
        setLoading(true);
        router.push(href);
      }}
    >
      {label}
    </ActionButton>
  );
}
