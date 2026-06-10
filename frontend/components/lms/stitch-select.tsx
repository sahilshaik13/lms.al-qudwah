'use client';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { MaterialIcon } from '@/components/lms/material-icon';
import { cn } from '@/lib/utils';

export interface StitchSelectOption {
  value: string;
  label: string;
}

interface StitchSelectProps {
  id?: string;
  value: string;
  onValueChange: (value: string) => void;
  placeholder: string;
  options: readonly StitchSelectOption[];
  className?: string;
}

const triggerBase = cn(
  'flex h-11 w-full min-h-[44px] items-center justify-between gap-3',
  'rounded-lg border border-[#3f4941] bg-[#1c211d] px-4 py-2.5',
  'text-base text-[#dfe4dd] shadow-none outline-none transition-all duration-200',
  'hover:border-[#889489]',
  'focus:border-primary focus:ring-2 focus:ring-primary/25',
  'data-[state=open]:border-primary data-[state=open]:ring-2 data-[state=open]:ring-primary/25',
  'data-[placeholder]:text-[rgba(190,202,190,0.55)]',
  '[&>svg]:hidden'
);

/** Dark-themed select matching create-course form inputs */
export function StitchSelect({
  id,
  value,
  onValueChange,
  placeholder,
  options,
  className,
}: StitchSelectProps) {
  return (
    <Select value={value || undefined} onValueChange={onValueChange}>
      <SelectTrigger id={id} className={cn(triggerBase, 'relative pr-10', className)}>
        <SelectValue placeholder={placeholder} className="flex-1 truncate text-left" />
        <MaterialIcon
          name="expand_more"
          size={20}
          className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant"
        />
      </SelectTrigger>
      <SelectContent
        className={cn(
          'bg-[#1c211d] border border-[#3f4941] text-[#dfe4dd]',
          'rounded-lg shadow-[0_12px_40px_rgba(0,0,0,0.45)]',
          'z-[100] min-w-[var(--radix-select-trigger-width)]'
        )}
        position="popper"
        sideOffset={6}
      >
        {options.map((opt) => (
          <SelectItem
            key={opt.value}
            value={opt.value}
            className={cn(
              'text-[#dfe4dd] rounded-md py-2.5 pl-3 pr-8 cursor-pointer text-sm',
              'focus:bg-[#262b27] focus:text-[#dfe4dd]',
              'data-[highlighted]:bg-[#262b27]',
              'data-[state=checked]:bg-primary/15 data-[state=checked]:text-primary data-[state=checked]:font-medium',
              '[&_svg]:text-primary'
            )}
          >
            {opt.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
