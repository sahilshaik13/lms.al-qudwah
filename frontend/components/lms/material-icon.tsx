import { cn } from '@/lib/utils';

interface MaterialIconProps {
  name: string;
  filled?: boolean;
  className?: string;
  size?: number;
}

export function MaterialIcon({ name, filled = false, className, size = 24 }: MaterialIconProps) {
  return (
    <span
      className={cn('material-symbols-outlined', filled && 'material-symbols-filled', className)}
      style={{ fontSize: size }}
      aria-hidden
    >
      {name}
    </span>
  );
}
