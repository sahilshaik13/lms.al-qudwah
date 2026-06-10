'use client';

import { useEffect, useState } from 'react';
import { MaterialIcon } from '@/components/lms/material-icon';
import { getCourseAnnouncements } from '@/lib/data-api';
import type { CourseAnnouncement } from '@/lib/types';

interface CourseAnnouncementBannerProps {
  courseId: string;
}

export function CourseAnnouncementBanner({ courseId }: CourseAnnouncementBannerProps) {
  const [announcement, setAnnouncement] = useState<CourseAnnouncement | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    void getCourseAnnouncements(courseId)
      .then((rows) => setAnnouncement(rows[0] ?? null))
      .catch(() => setAnnouncement(null));
  }, [courseId]);

  if (!announcement || dismissed) return null;

  return (
    <div
      className="mb-4 rounded-xl border border-secondary/30 bg-secondary-container/20 px-4 py-3"
      data-testid="course-announcement-banner"
    >
      <div className="flex items-start gap-3">
        <MaterialIcon name="campaign" size={22} className="text-secondary shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-on-surface">{announcement.title}</p>
          <p className="text-sm text-on-surface-variant mt-1 whitespace-pre-wrap">
            {announcement.body}
          </p>
        </div>
        <button
          type="button"
          aria-label="Dismiss announcement"
          onClick={() => setDismissed(true)}
          className="text-on-surface-variant hover:text-on-surface shrink-0"
        >
          <MaterialIcon name="close" size={20} />
        </button>
      </div>
    </div>
  );
}
