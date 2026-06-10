'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  deleteAdminSectionQuiz,
  deleteLessonResource,
  getAdminSectionQuiz,
  saveAdminSectionQuiz,
  saveLessonChapters,
  uploadLessonCaption,
  uploadLessonResource,
} from '@/lib/data-api';
import { loadLessonResources } from '@/lib/lesson-learning-cache';
import type { LessonChapter, LessonResource, QuizQuestion } from '@/lib/types';

interface LessonLearningAdminProps {
  courseId: string;
  lessonId: string;
  sectionId: string;
}

function emptyQuestion(position: number): QuizQuestion {
  return {
    id: crypto.randomUUID(),
    question: '',
    type: 'mcq',
    position,
    options: [
      { id: 'a', text: 'Option A', is_correct: true },
      { id: 'b', text: 'Option B', is_correct: false },
    ],
  };
}

export function LessonLearningAdmin({ courseId, lessonId, sectionId }: LessonLearningAdminProps) {
  const [quizTitle, setQuizTitle] = useState('');
  const [passScore, setPassScore] = useState(70);
  const [attempts, setAttempts] = useState(3);
  const [showAnswers, setShowAnswers] = useState(true);
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [chapters, setChapters] = useState<LessonChapter[]>([]);
  const [resources, setResources] = useState<LessonResource[]>([]);
  const [captionLang, setCaptionLang] = useState('en');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const [quiz, res, ch] = await Promise.all([
        getAdminSectionQuiz(courseId, sectionId),
        loadLessonResources(courseId, lessonId, true),
        import('@/lib/data-api').then((m) => m.getLessonChapters(courseId, lessonId, true)),
      ]);
      if (quiz) {
        setQuizTitle(quiz.title);
        setPassScore(quiz.pass_score);
        setAttempts(quiz.attempts_allowed);
        setShowAnswers(quiz.show_answers ?? true);
        setQuestions(quiz.questions);
      } else {
        setQuizTitle('Module quiz');
        setQuestions([emptyQuestion(0)]);
      }
      setResources(res);
      setChapters(ch);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load');
    }
  }, [courseId, lessonId, sectionId]);

  useEffect(() => {
    void load();
  }, [load]);

  const saveQuiz = async () => {
    setSaving(true);
    setError('');
    setMessage('');
    try {
      await saveAdminSectionQuiz(courseId, sectionId, {
        title: quizTitle,
        pass_score: passScore,
        attempts_allowed: attempts,
        show_answers: showAnswers,
        questions,
      });
      setMessage('Quiz saved');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const removeQuiz = async () => {
    await deleteAdminSectionQuiz(courseId, sectionId);
    setMessage('Quiz removed');
    await load();
  };

  const saveChaptersHandler = async () => {
    setSaving(true);
    try {
      await saveLessonChapters(courseId, lessonId, chapters);
      setMessage('Chapters saved');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="p-4">
      <h3 className="mb-4 text-lg font-semibold">Lesson learning tools</h3>
      {message && (
        <Alert className="mb-3">
          <AlertDescription>{message}</AlertDescription>
        </Alert>
      )}
      {error && (
        <Alert variant="destructive" className="mb-3">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <Tabs defaultValue="quiz">
        <TabsList>
          <TabsTrigger value="quiz">Quiz</TabsTrigger>
          <TabsTrigger value="chapters">Chapters</TabsTrigger>
          <TabsTrigger value="resources">Resources</TabsTrigger>
          <TabsTrigger value="captions">Captions</TabsTrigger>
        </TabsList>

        <TabsContent value="quiz" className="space-y-4 pt-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <Label>Title</Label>
              <Input value={quizTitle} onChange={(e) => setQuizTitle(e.target.value)} />
            </div>
            <div>
              <Label>Pass score %</Label>
              <Input
                type="number"
                min={0}
                max={100}
                value={passScore}
                onChange={(e) => setPassScore(Number(e.target.value))}
              />
            </div>
            <div>
              <Label>Attempts</Label>
              <Input
                type="number"
                min={1}
                max={20}
                value={attempts}
                onChange={(e) => setAttempts(Number(e.target.value))}
              />
            </div>
            <label className="flex items-end gap-2 pb-2 text-sm">
              <input
                type="checkbox"
                checked={showAnswers}
                onChange={(e) => setShowAnswers(e.target.checked)}
              />
              Show answers after pass
            </label>
          </div>
          {questions.map((q, qi) => (
            <div key={q.id} className="space-y-2 rounded border p-3">
              <Input
                placeholder="Question"
                value={q.question}
                onChange={(e) => {
                  const next = [...questions];
                  next[qi] = { ...q, question: e.target.value };
                  setQuestions(next);
                }}
              />
              <div className="grid gap-2 sm:grid-cols-2">
                <Input
                  type="number"
                  min={1}
                  max={100}
                  placeholder="Points"
                  value={q.points ?? 1}
                  onChange={(e) => {
                    const next = [...questions];
                    next[qi] = { ...q, points: Number(e.target.value) || 1 };
                    setQuestions(next);
                  }}
                />
                <Input
                  placeholder="Explanation (shown after pass)"
                  value={q.explanation ?? ''}
                  onChange={(e) => {
                    const next = [...questions];
                    next[qi] = { ...q, explanation: e.target.value };
                    setQuestions(next);
                  }}
                />
              </div>
              <select
                className="rounded border px-2 py-1 text-sm"
                value={q.type}
                onChange={(e) => {
                  const next = [...questions];
                  const newType = e.target.value as QuizQuestion['type'];
                  const options =
                    newType === 'true_false'
                      ? [
                          { id: 'true', text: 'True', is_correct: true },
                          { id: 'false', text: 'False', is_correct: false },
                        ]
                      : q.options;
                  next[qi] = { ...q, type: newType, options };
                  setQuestions(next);
                }}
              >
                <option value="mcq">Multiple choice</option>
                <option value="true_false">True / False</option>
              </select>
              {(q.options ?? []).map((opt, oi) => (
                <div key={opt.id} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name={`correct-${q.id}`}
                    checked={!!opt.is_correct}
                    onChange={() => {
                      const next = [...questions];
                      const opts = (q.options ?? []).map((o, j) => ({
                        ...o,
                        is_correct: j === oi,
                      }));
                      next[qi] = { ...q, options: opts };
                      setQuestions(next);
                    }}
                  />
                  <Input
                    value={opt.text}
                    onChange={(e) => {
                      const next = [...questions];
                      const opts = [...(q.options ?? [])];
                      opts[oi] = { ...opt, text: e.target.value };
                      next[qi] = { ...q, options: opts };
                      setQuestions(next);
                    }}
                  />
                </div>
              ))}
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setQuestions((prev) => [...prev, emptyQuestion(prev.length)])}
            >
              Add question
            </Button>
            <Button onClick={() => void saveQuiz()} disabled={saving}>
              Save quiz
            </Button>
            <Button type="button" variant="destructive" onClick={() => void removeQuiz()}>
              Delete quiz
            </Button>
          </div>
        </TabsContent>

        <TabsContent value="chapters" className="space-y-3 pt-4">
          {chapters.map((ch, i) => (
            <div key={i} className="grid gap-2 sm:grid-cols-3">
              <Input
                placeholder="Title"
                value={ch.title}
                onChange={(e) => {
                  const next = [...chapters];
                  next[i] = { ...ch, title: e.target.value };
                  setChapters(next);
                }}
              />
              <Input
                type="number"
                placeholder="Start (sec)"
                value={ch.start_seconds}
                onChange={(e) => {
                  const next = [...chapters];
                  next[i] = { ...ch, start_seconds: Number(e.target.value) };
                  setChapters(next);
                }}
              />
              <Input
                type="number"
                placeholder="End (sec, optional)"
                value={ch.end_seconds ?? ''}
                onChange={(e) => {
                  const next = [...chapters];
                  next[i] = {
                    ...ch,
                    end_seconds: e.target.value ? Number(e.target.value) : undefined,
                  };
                  setChapters(next);
                }}
              />
            </div>
          ))}
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                setChapters((prev) => [...prev, { title: 'New chapter', start_seconds: 0 }])
              }
            >
              Add chapter
            </Button>
            <Button onClick={() => void saveChaptersHandler()} disabled={saving}>
              Save chapters
            </Button>
          </div>
        </TabsContent>

        <TabsContent value="resources" className="space-y-3 pt-4">
          <ul className="space-y-1 text-sm">
            {resources.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2">
                <a href={r.file_url} target="_blank" rel="noreferrer" className="text-primary hover:underline">
                  {r.title}
                </a>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    void deleteLessonResource(courseId, lessonId, r.id).then(load)
                  }
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              const title = String(fd.get('title') || 'Resource');
              const file = fd.get('file') as File | null;
              if (!file?.size) return;
              void uploadLessonResource(courseId, lessonId, title, file).then(() => {
                setMessage('Resource uploaded');
                void load();
                e.currentTarget.reset();
              });
            }}
          >
            <Input name="title" placeholder="Title" className="max-w-xs" required />
            <Input name="file" type="file" required />
            <Button type="submit">Upload</Button>
          </form>
        </TabsContent>

        <TabsContent value="captions" className="space-y-3 pt-4">
          <p className="text-sm text-muted-foreground">Upload VTT or SRT caption files.</p>
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <Label>Language code</Label>
              <Input value={captionLang} onChange={(e) => setCaptionLang(e.target.value)} />
            </div>
            <Input
              id="caption-file"
              type="file"
              accept=".vtt,.srt,text/vtt"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                void uploadLessonCaption(courseId, lessonId, captionLang, file).then(() => {
                  setMessage(`Caption uploaded (${captionLang})`);
                });
              }}
            />
          </div>
        </TabsContent>
      </Tabs>
    </Card>
  );
}
