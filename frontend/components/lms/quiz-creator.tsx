'use client';

import { MaterialIcon } from '@/components/lms/material-icon';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import type { QuizQuestion } from '@/lib/types';
import type { QuizDraft } from '@/lib/curriculum-draft';
import { cn } from '@/lib/utils';

export interface ModuleTriggerLessonOption {
  id: string;
  title: string;
  durationSeconds: number;
}

function emptyQuestion(position: number, lessonId?: string | null): QuizQuestion {
  return {
    id: crypto.randomUUID(),
    question: '',
    type: 'mcq',
    position,
    lesson_id: lessonId ?? null,
    options: [
      { id: 'a', text: 'Option A', is_correct: true },
      { id: 'b', text: 'Option B', is_correct: false },
    ],
  };
}

const QUESTION_TYPE_LABELS: Record<QuizQuestion['type'], string> = {
  mcq: 'Multiple choice',
  true_false: 'True / False',
};

interface QuizCreatorProps {
  value: QuizDraft;
  onChange: (v: QuizDraft) => void;
  durationSeconds?: number;
  disabled?: boolean;
  className?: string;
  heading?: string;
  /** Lessons in this module — assign each question to unlock after lesson completion */
  moduleTriggerLessons?: ModuleTriggerLessonOption[];
}

export function QuizCreator({
  value,
  onChange,
  durationSeconds = 0,
  disabled,
  className,
  heading = 'Module quiz',
  moduleTriggerLessons,
}: QuizCreatorProps) {
  const defaultLessonId =
    moduleTriggerLessons?.[moduleTriggerLessons.length - 1]?.id ?? null;
  const questions = value.questions.length
    ? value.questions
    : [emptyQuestion(0, defaultLessonId)];

  const update = (patch: Partial<QuizDraft>) => onChange({ ...value, ...patch });

  const updateQuestion = (index: number, patch: Partial<QuizQuestion>) => {
    const next = [...questions];
    next[index] = { ...next[index], ...patch };
    update({ questions: next });
  };

  const removeQuestion = (index: number) => {
    if (questions.length <= 1) return;
    const next = questions
      .filter((_, i) => i !== index)
      .map((q, i) => ({ ...q, position: i }));
    update({ questions: next });
  };

  const addOption = (qi: number) => {
    const q = questions[qi];
    const opts = q.options ?? [];
    const letter = String.fromCharCode(97 + opts.length);
    updateQuestion(qi, {
      options: [...opts, { id: letter, text: `Option ${letter.toUpperCase()}`, is_correct: false }],
    });
  };

  return (
    <div className={cn('space-y-5', className)}>
      {/* Header */}
      <div className="flex items-center gap-2.5">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-primary/30 bg-primary/10 text-primary">
          <MaterialIcon name="quiz" size={20} />
        </div>
        <div>
          <h4 className="font-text-base text-text-base font-semibold text-on-surface leading-tight">
            {heading}
          </h4>
          <p className="text-xs text-on-surface-variant mt-0.5">
            One quiz per module. Assign each question to a lesson — it unlocks when the student
            completes that lesson.
          </p>
        </div>
      </div>

      {/* Settings */}
      <div className="rounded-xl border border-[#262626] bg-surface-container-low/50 p-4 space-y-4">
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_5.5rem_5.5rem]">
          <div className="space-y-1.5 sm:col-span-1">
            <Label htmlFor="quiz-title" className="text-xs text-on-surface-variant">
              Quiz title
            </Label>
            <input
              id="quiz-title"
              className="form-input-dark w-full"
              value={value.title}
              disabled={disabled}
              placeholder="e.g. Module 1 check-in"
              onChange={(e) => update({ title: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="quiz-pass" className="text-xs text-on-surface-variant">
              Pass %
            </Label>
            <input
              id="quiz-pass"
              type="number"
              min={0}
              max={100}
              className="form-input-dark w-full text-center tabular-nums"
              value={value.pass_score}
              disabled={disabled}
              onChange={(e) => update({ pass_score: Number(e.target.value) })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="quiz-attempts" className="text-xs text-on-surface-variant">
              Attempts
            </Label>
            <input
              id="quiz-attempts"
              type="number"
              min={1}
              max={20}
              className="form-input-dark w-full text-center tabular-nums"
              value={value.attempts_allowed}
              disabled={disabled}
              onChange={(e) => update({ attempts_allowed: Number(e.target.value) })}
            />
          </div>
        </div>

        <div className="flex items-center gap-2.5 pt-1 border-t border-outline-variant/60">
          <Checkbox
            id="quiz-show-answers"
            checked={value.show_answers}
            disabled={disabled}
            onCheckedChange={(checked) => update({ show_answers: checked === true })}
          />
          <Label
            htmlFor="quiz-show-answers"
            className="text-sm text-on-surface-variant font-normal cursor-pointer"
          >
            Show correct answers after the student passes
          </Label>
        </div>
      </div>

      {/* Questions */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium uppercase tracking-wider text-on-surface-variant">
            Questions ({questions.length})
          </span>
        </div>

        {questions.map((q, qi) => (
          <div
            key={q.id}
            className="rounded-xl border border-[#262626] bg-[#0A0A0A] overflow-hidden"
          >
            <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-[#262626] bg-surface-container/40">
              <span className="text-xs font-semibold text-primary font-text-mono">
                Q{qi + 1}
              </span>
              {questions.length > 1 && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => removeQuestion(qi)}
                  className="text-xs text-on-surface-variant hover:text-destructive transition-colors flex items-center gap-1"
                >
                  <MaterialIcon name="delete" size={16} />
                  Remove
                </button>
              )}
            </div>

            <div className="p-4 space-y-4">
              <div className="space-y-1.5">
                <Label className="text-xs text-on-surface-variant">Question</Label>
                <input
                  className="form-input-dark w-full"
                  placeholder="What should students know after this module?"
                  value={q.question}
                  disabled={disabled}
                  onChange={(e) => updateQuestion(qi, { question: e.target.value })}
                />
              </div>

              {moduleTriggerLessons && moduleTriggerLessons.length > 0 && (
                <div className="space-y-1.5">
                  <Label className="text-xs text-on-surface-variant">Unlock after lesson</Label>
                  <select
                    className="form-input-dark w-full"
                    value={q.lesson_id ?? defaultLessonId ?? ''}
                    disabled={disabled}
                    onChange={(e) =>
                      updateQuestion(qi, { lesson_id: e.target.value || null })
                    }
                  >
                    {moduleTriggerLessons.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.title}
                      </option>
                    ))}
                  </select>
                  <p className="text-[10px] text-on-surface-variant">
                    Students see this question after they complete this lesson.
                  </p>
                </div>
              )}

              <div className="space-y-1.5 max-w-xs">
                <Label className="text-xs text-on-surface-variant">Answer type</Label>
                <select
                  className="form-input-dark w-full cursor-pointer"
                  value={q.type}
                  disabled={disabled}
                  onChange={(e) => {
                    const newType = e.target.value as QuizQuestion['type'];
                    const options =
                      newType === 'true_false'
                        ? [
                            { id: 'true', text: 'True', is_correct: true },
                            { id: 'false', text: 'False', is_correct: false },
                          ]
                        : q.type === 'mcq'
                          ? q.options
                          : [
                              { id: 'a', text: 'Option A', is_correct: true },
                              { id: 'b', text: 'Option B', is_correct: false },
                            ];
                    updateQuestion(qi, { type: newType, options });
                  }}
                >
                  {Object.entries(QUESTION_TYPE_LABELS).map(([val, label]) => (
                    <option key={val} value={val}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Label className="text-xs text-on-surface-variant">
                    {q.type === 'true_false' ? 'Correct answer' : 'Options — select one correct'}
                  </Label>
                  {q.type === 'mcq' && (q.options?.length ?? 0) < 6 && (
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => addOption(qi)}
                      className="text-xs text-primary hover:underline"
                    >
                      + Add option
                    </button>
                  )}
                </div>
                <div className="space-y-2">
                  {(q.options ?? []).map((opt, oi) => (
                    <div
                      key={opt.id}
                      className={cn(
                        'flex items-center gap-3 rounded-lg border px-3 py-2 transition-colors',
                        opt.is_correct
                          ? 'border-primary/40 bg-primary/5'
                          : 'border-[#262626] bg-surface-container-low/30'
                      )}
                    >
                      <label className="flex items-center gap-2 shrink-0 cursor-pointer">
                        <input
                          type="radio"
                          name={`correct-${q.id}`}
                          checked={!!opt.is_correct}
                          disabled={disabled}
                          className="accent-primary h-4 w-4"
                          onChange={() => {
                            const opts = (q.options ?? []).map((o, j) => ({
                              ...o,
                              is_correct: j === oi,
                            }));
                            updateQuestion(qi, { options: opts });
                          }}
                        />
                        <span className="text-[10px] uppercase tracking-wide text-on-surface-variant w-14">
                          {opt.is_correct ? 'Correct' : 'Option'}
                        </span>
                      </label>
                      <input
                        className="form-input-dark flex-1 min-w-0 border-0 bg-transparent px-0 focus:ring-0"
                        value={opt.text}
                        disabled={disabled || q.type === 'true_false'}
                        placeholder={`Answer ${oi + 1}`}
                        onChange={(e) => {
                          const opts = [...(q.options ?? [])];
                          opts[oi] = { ...opt, text: e.target.value };
                          updateQuestion(qi, { options: opts });
                        }}
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>

      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled}
        onClick={() =>
          update({
            questions: [...questions, emptyQuestion(questions.length, defaultLessonId)],
          })
        }
        className="border-[#262626] text-on-surface-variant hover:border-primary/50 hover:text-primary"
      >
        <MaterialIcon name="add" size={18} />
        Add question
      </Button>
    </div>
  );
}

export function defaultQuizDraft(): QuizDraft {
  return {
    title: 'Module quiz',
    pass_score: 70,
    attempts_allowed: 3,
    show_answers: true,
    trigger_at_seconds: null,
    trigger_lesson_id: null,
    questions: [emptyQuestion(0)],
  };
}
