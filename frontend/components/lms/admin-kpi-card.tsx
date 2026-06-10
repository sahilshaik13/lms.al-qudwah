import Link from 'next/link';
import { MaterialIcon } from '@/components/lms/material-icon';
import { cn } from '@/lib/utils';

interface AdminKpiCardProps {
  label: string;
  value: string;
  icon: string;
  tone?: 'primary' | 'secondary' | 'tertiary';
  href?: string;
  hint?: string;
}

/** KPI card from admin_dashboard_bilingual_premium/code.html */
export function AdminKpiCard({
  label,
  value,
  icon,
  tone = 'primary',
  href,
  hint,
}: AdminKpiCardProps) {
  const iconTone = {
    primary: 'text-primary',
    secondary: 'text-secondary',
    tertiary: 'text-tertiary',
  }[tone];

  const body = (
    <div className="bg-[#0F0F0F] border border-[#262626] rounded-xl p-padding-card flex flex-col gap-4 bento-hover transition-all h-full">
      <div className="flex justify-between items-start">
        <div>
          <p className="font-text-xs text-text-xs text-on-surface-variant uppercase tracking-wider">
            {label}
          </p>
          <h3 className="font-text-4xl text-text-4xl text-on-surface mt-1">{value}</h3>
        </div>
        <div
          className={cn(
            'w-10 h-10 rounded-full bg-surface-container flex items-center justify-center shrink-0',
            iconTone
          )}
        >
          <MaterialIcon name={icon} size={22} />
        </div>
      </div>
      {hint && (
        <p className="font-text-sm text-text-sm text-on-surface-variant">{hint}</p>
      )}
    </div>
  );

  if (href) {
    return (
      <Link href={href} className="block h-full">
        {body}
      </Link>
    );
  }

  return body;
}
