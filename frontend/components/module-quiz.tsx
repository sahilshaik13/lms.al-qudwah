'use client';

/** Canonical student quiz UI — assessments are module/section-scoped (not per-lesson). */

import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { CheckCircle2, Lock, XCircle } from 'lucide-react';
import { getSectionQuiz, submitSectionQuiz } from '@/lib/data-api';
import { subscribeToEnrollmentProgress } from '@/lib/realtime-subscriptions';
import type { Progress, QuizSubmitResult, StudentQuiz } from '@/lib/types';

interface ModuleQuizProps {
  courseId: string;
  sectionId: string;
  moduleTitle?: string;
  onPassed?: () => void;
  mode?: 'student' | 'admin';
  progress?: Progress[];
  enrollmentId?: string;
  realtimeToken?: string | null;
}

export function ModuleQuiz({
  courseId,
  sectionId,
  moduleTitle,
  onPassed,
  mode = 'student',
  progress = [],
  enrollmentId,
  realtimeToken,
}: ModuleQuizProps) {
  const previewOnly = mode === 'admin';
  const [quiz, setQuiz] = useState<StudentQuiz | null>(null);
  const [loading, setLoading] = useState(true);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<QuizSubmitResult | null>(null);
  const [error, setError] = useState('');
  const hasLoadedOnceRef = useRef(false);

  const load = useCallback(
    async (options?: { silent?: boolean }) => {
      const silent = options?.silent ?? false;
      if (!silent) {
        setLoading(true);
      }
      setError('');
      try {
        const data = await getSectionQuiz(courseId, sectionId, previewOnly);
        setQuiz(data);
        if (!data?.passed) {
          setResult(null);
          if (!silent) {
            setAnswers({});
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load quiz');
      } finally {
        if (!silent) {
          setLoading(false);
        }
      }
    },
    [courseId, sectionId, previewOnly]
  );

  const completedLessonKey = progress
    .filter((p) => p.is_completed)
    .map((p) => p.lesson_id)
    .sort()
    .join(',');

  useEffect(() => {
    void load({ silent: hasLoadedOnceRef.current });
    hasLoadedOnceRef.current = true;
  }, [load, completedLessonKey]);

  useEffect(() => {
    if (previewOnly || !enrollmentId || !realtimeToken) return;

    const channel = subscribeToEnrollmentProgress(
      enrollmentId,
      realtimeToken,
      () => {
        void load({ silent: true });
      },
      'quiz'
    );

    return () => {
      channel?.unsubscribe();
    };
  }, [previewOnly, enrollmentId, realtimeToken, load]);

  const handleSubmit = async () => {
    if (!quiz || previewOnly || quiz.all_questions_unlocked === false) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await submitSectionQuiz(courseId, sectionId, answers);
      setResult(res);
      if (res.passed) {
        onPassed?.();
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submit failed');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <p className="text-sm text-muted-foreground">Loading module quiz…</p>;
  }

  if (!quiz) {
    return null;
  }

  const attemptsLeft = Math.max(0, quiz.attempts_allowed - quiz.attempts_used);
  const showReview = result?.review && result.review.length > 0;
  const lockedLessons = quiz.locked_lessons ?? [];
  const hasLockedLessons = !previewOnly && lockedLessons.length > 0;
  const canSubmit =
    !previewOnly &&
    quiz.all_questions_unlocked !== false &&
    quiz.questions.length > 0 &&
    quiz.questions.every((q) => Boolean(answers[q.id]));

  if (!previewOnly && !quiz.passed && quiz.questions.length === 0 && lockedLessons.length > 0) {
    return (
      <Card className="p-4 border-amber-500/30 bg-amber-500/5" data-testid="module-quiz-locked">
        <div className="flex items-start gap-3">
          <Lock className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-2">
            <h3 className="font-semibold">{quiz.title}</h3>
            <p className="text-sm text-muted-foreground">
              Complete the lesson{lockedLessons.length > 1 ? 's' : ''} below to unlock the module
              quiz questions.
            </p>
            <ul className="text-sm space-y-1">
              {lockedLessons.map((item) => (
                <li key={item.lesson_id}>
                  <strong>{item.lesson_title}</strong>
                  {item.question_count > 1
                    ? ` — ${item.question_count} questions`
                    : ' — 1 question'}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <Card className="p-4 space-y-4" data-testid="module-quiz">
      {previewOnly && (
        <Alert>
          <AlertDescription>
            Instructor preview — you can try the questions here; student submissions are saved only
            for enrolled learners after they complete each assigned lesson.
          </AlertDescription>
        </Alert>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="font-semibold">{quiz.title}</h3>
          <Badge variant="secondary">Module quiz</Badge>
        </div>
        <span className="text-sm text-muted-foreground">
          {moduleTitle ? `${moduleTitle} · ` : ''}
          Pass: {quiz.pass_score}% · Attempts: {quiz.attempts_used}/{quiz.attempts_allowed}
        </span>
      </div>

      {hasLockedLessons && (
        <Alert className="border-amber-500/30 bg-amber-500/5">
          <AlertDescription className="space-y-2">
            <p>
              Answer the unlocked questions below. Complete these lessons to unlock the rest and
              submit the full module quiz:
            </p>
            <ul className="space-y-1">
              {lockedLessons.map((item) => (
                <li key={item.lesson_id}>
                  <strong>{item.lesson_title}</strong>
                  {item.question_count > 1
                    ? ` — ${item.question_count} more questions`
                    : ' — 1 more question'}
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      {quiz.passed && !showReview && (
        <Alert>
          <AlertDescription>
            Module quiz passed{quiz.best_score != null ? ` (best: ${quiz.best_score}%)` : ''}.
          </AlertDescription>
        </Alert>
      )}

      {result && !showReview && (
        <Alert variant={result.passed ? 'default' : 'destructive'}>
          <AlertDescription>
            Score: {result.score}% ({result.correct_count}/{result.total_questions} correct).
            {!result.passed &&
              (result.attempts_remaining > 0
                ? ` ${result.attempts_remaining} attempt(s) left.`
                : ' No attempts remaining.')}
          </AlertDescription>
        </Alert>
      )}

      {showReview && (
        <div className="space-y-3 rounded-md border border-green-600/30 bg-green-50/50 p-3 dark:bg-green-950/20">
          <p className="font-medium text-green-800 dark:text-green-200">
            Passed with {result!.score}% — review your answers
          </p>
          {result!.review!.map((item) => (
            <div key={item.question_id} className="rounded border bg-background p-3 text-sm">
              <div className="flex items-start gap-2">
                {item.correct ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-600" />
                ) : (
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                )}
                <div className="space-y-1">
                  <p>
                    Your answer: <strong>{String(item.your_answer ?? '—')}</strong>
                  </p>
                  {!item.correct && item.correct_answer && (
                    <p className="text-muted-foreground">Correct: {item.correct_answer}</p>
                  )}
                  {item.explanation && (
                    <p className="text-muted-foreground italic">{item.explanation}</p>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {!showReview && (previewOnly || (!quiz.passed && attemptsLeft > 0)) && quiz.questions.length > 0 && (
        <div className="space-y-4">
          {quiz.questions.map((q, idx) => (
            <div key={q.id} className="space-y-2 rounded-md border p-3">
              <p className="font-medium">
                {idx + 1}. {q.question}
              </p>
              <div className="space-y-2">
                {(q.options ?? []).map((opt) => (
                  <label key={opt.id} className="flex cursor-pointer items-center gap-2 text-sm">
                    <input
                      type="radio"
                      name={`q-${q.id}`}
                      checked={answers[q.id] === opt.id}
                      onChange={() => setAnswers((prev) => ({ ...prev, [q.id]: opt.id }))}
                    />
                    {opt.text}
                  </label>
                ))}
              </div>
            </div>
          ))}
          {!previewOnly && (
            <Button
              onClick={() => void handleSubmit()}
              disabled={submitting || !canSubmit}
              data-testid="submit-module-quiz"
            >
              {submitting
                ? 'Submitting…'
                : hasLockedLessons
                  ? 'Complete remaining lessons to submit'
                  : 'Submit module quiz'}
            </Button>
          )}
        </div>
      )}
    </Card>
  );
}
