'use client';

import { MaterialIcon } from '@/components/lms/material-icon';
import { cn } from '@/lib/utils';

const STEPS = [
  { id: 1, label: 'Details' },
  { id: 2, label: 'Curriculum' },
  { id: 3, label: 'Publish' },
] as const;

interface CourseCreationStepperProps {
  current: 1 | 2 | 3;
  variant?: 'hero' | 'compact';
  className?: string;
}

export function CourseCreationStepper({
  current,
  variant = 'hero',
  className,
}: CourseCreationStepperProps) {
  if (variant === 'hero') {
    return (
      <div className={cn('w-full flex items-center mb-stack-lg', className)}>
        {STEPS.map((step, index) => (
          <div key={step.id} className="contents">
            <div className="flex flex-col items-center">
              <div
                className={cn(
                  'w-10 h-10 rounded-full flex items-center justify-center font-bold',
                  current === step.id
                    ? 'bg-[#2E8B57] text-white shadow-[0_0_15px_rgba(46,139,87,0.3)]'
                    : current > step.id
                      ? 'bg-primary text-on-primary'
                      : 'bg-[#0F0F0F] border border-[#262626] text-on-surface-variant'
                )}
              >
                {current > step.id ? (
                  <MaterialIcon name="check" size={18} />
                ) : (
                  step.id
                )}
              </div>
              <span
                className={cn(
                  'text-xs font-semibold mt-2 uppercase tracking-widest',
                  current >= step.id ? 'text-[#2E8B57]' : 'text-on-surface-variant'
                )}
              >
                {step.label}
              </span>
            </div>
            {index < STEPS.length - 1 && (
              <div className="flex-1 h-px bg-[#262626] mx-4 mb-6" />
            )}
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className={cn('flex items-center justify-between w-full relative mb-stack-md', className)}>
      <div className="absolute top-1/2 left-0 w-full h-px bg-outline-variant -z-10 -translate-y-1/2" />
      <div
        className="absolute top-1/2 left-0 h-px bg-primary -z-10 -translate-y-1/2 transition-all duration-300"
        style={{ width: current === 1 ? '0%' : current === 2 ? '50%' : '100%' }}
      />
      {STEPS.map((step) => {
        const done = current > step.id;
        const active = current === step.id;
        return (
          <div key={step.id} className="flex flex-col items-center gap-2 bg-black px-2">
            <div
              className={cn(
                'w-8 h-8 rounded-full flex items-center justify-center border',
                done && 'bg-primary text-on-primary border-primary',
                active && !done && 'bg-surface-container-high text-primary border-primary shadow-[0_0_10px_rgba(126,217,158,0.2)]',
                !done && !active && 'bg-surface-container text-on-surface-variant border-outline-variant'
              )}
            >
              {done ? (
                <MaterialIcon name="check" size={16} />
              ) : (
                <span className="font-text-sm text-text-sm font-bold">{step.id}</span>
              )}
            </div>
            <span
              className={cn(
                'font-text-xs text-text-xs',
                active || done ? 'text-primary' : 'text-on-surface-variant'
              )}
            >
              {step.label}
            </span>
          </div>
        );
      })}
    </div>
  );
}
