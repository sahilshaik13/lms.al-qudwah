'use client';

import { useEffect, useState } from 'react';
import { MaterialIcon } from '@/components/lms/material-icon';
import { Button } from '@/components/ui/button';
import {
  getCourseReviews,
  submitCourseReview,
  getStudentEnrollments,
} from '@/lib/data-api';
import type { CourseRatingSummary } from '@/lib/types';

interface CourseReviewsPanelProps {
  courseId: string;
  isEnrolled: boolean;
}

export function CourseReviewsPanel({ courseId, isEnrolled }: CourseReviewsPanelProps) {
  const [summary, setSummary] = useState<CourseRatingSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [rating, setRating] = useState(5);
  const [reviewText, setReviewText] = useState('');
  const [canReview, setCanReview] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    void getCourseReviews(courseId)
      .then(setSummary)
      .catch(() => setSummary(null))
      .finally(() => setLoading(false));
  }, [courseId]);

  useEffect(() => {
    if (!isEnrolled) {
      setCanReview(false);
      return;
    }
    void getStudentEnrollments()
      .then((rows) => {
        const enrollment = rows.find((e) => e.course_id === courseId);
        setCanReview(Boolean(enrollment && Number(enrollment.progress_percentage) >= 20));
      })
      .catch(() => setCanReview(false));
  }, [courseId, isEnrolled]);

  const handleSubmit = async () => {
    setSubmitting(true);
    setMessage('');
    try {
      await submitCourseReview(courseId, { rating, review_text: reviewText.trim() || null });
      const refreshed = await getCourseReviews(courseId);
      setSummary(refreshed);
      setMessage('Thank you for your review!');
      setReviewText('');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Could not submit review');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <p className="text-sm text-on-surface-variant">Loading reviews…</p>;
  }

  return (
    <section className="space-y-4" data-testid="course-reviews-panel">
      <div className="flex items-center gap-2">
        <MaterialIcon name="star" size={20} className="text-amber-400" filled />
        <span className="text-lg font-semibold text-on-surface">
          {summary?.avg_rating ? summary.avg_rating.toFixed(1) : '—'}
        </span>
        <span className="text-sm text-on-surface-variant">
          ({summary?.total_reviews ?? 0} review{(summary?.total_reviews ?? 0) === 1 ? '' : 's'})
        </span>
      </div>

      {canReview && (
        <div className="rounded-xl border border-surface-variant bg-surface-container p-4 space-y-3">
          <p className="text-sm font-semibold text-on-surface">Leave a review</p>
          <div className="flex gap-1">
            {[1, 2, 3, 4, 5].map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setRating(value)}
                className="p-1"
                aria-label={`Rate ${value} stars`}
              >
                <MaterialIcon
                  name="star"
                  size={22}
                  className={value <= rating ? 'text-amber-400' : 'text-on-surface-variant'}
                  filled={value <= rating}
                />
              </button>
            ))}
          </div>
          <textarea
            value={reviewText}
            onChange={(e) => setReviewText(e.target.value)}
            rows={3}
            placeholder="Share your experience (optional)"
            className="w-full rounded-lg border border-surface-variant bg-surface-container-low px-3 py-2 text-sm"
          />
          <Button type="button" size="sm" onClick={() => void handleSubmit()} disabled={submitting}>
            Submit review
          </Button>
          {message && <p className="text-xs text-on-surface-variant">{message}</p>}
        </div>
      )}

      <ul className="space-y-3">
        {(summary?.reviews ?? []).map((review) => (
          <li key={review.id} className="rounded-lg border border-surface-variant p-3">
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="text-sm font-medium text-on-surface">{review.student_name}</span>
              <span className="text-xs text-amber-400">{'★'.repeat(review.rating)}</span>
            </div>
            {review.review_text && (
              <p className="text-sm text-on-surface-variant whitespace-pre-wrap">
                {review.review_text}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
