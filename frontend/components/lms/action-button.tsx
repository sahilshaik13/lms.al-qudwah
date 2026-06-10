'use client';

import { useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

type ActionButtonVariant = 'primary' | 'secondary' | 'outline';

interface ActionButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  loading?: boolean;
  loadingText?: string;
  variant?: ActionButtonVariant;
  children: ReactNode;
}

const variantClasses: Record<ActionButtonVariant, string> = {
  primary:
    'bg-primary text-black hover:bg-primary-fixed-dim hover:text-black',
  secondary:
    'bg-surface-container border border-surface-variant text-on-surface hover:border-primary-fixed-dim',
  outline:
    'border border-[#262626] text-on-surface-variant hover:bg-surface-container',
};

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
        'inline-flex items-center justify-center gap-2 font-semibold transition-colors disabled:opacity-60 disabled:pointer-events-none',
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
