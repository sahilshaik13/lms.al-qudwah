'use client';



import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  horizontalListSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

import {

  CourseVideoEditor,

  type CourseContentDraft,

  type LessonDraft,

} from '@/components/course-video-editor';

import { ActionButton } from '@/components/lms/action-button';
import { MaterialIcon } from '@/components/lms/material-icon';

import { QuizCreator, defaultQuizDraft } from '@/components/lms/quiz-creator';

import type {
  CourseCurriculumDraft,
  CurriculumSaveError,
  ModuleDraft,
  QuizDraft,
} from '@/lib/curriculum-draft';

import {
  curriculumToSyncPayload,
  emptyModule,
  mergeCurriculumFromCourse,
} from '@/lib/curriculum-draft';
import type { Course } from '@/lib/types';

import {

  getAdminSectionQuiz,
  getLessonChapters,
  reorderCourseContent,
  saveAdminSectionQuiz,
  saveLessonChapters,
} from '@/lib/data-api';

import type { LessonChapter, LessonVideoStatus } from '@/lib/types';

import { cn } from '@/lib/utils';

function lessonUploadSucceeded(lesson: LessonDraft): boolean {
  if (lesson.video_asset_id) return true;
  const status: LessonVideoStatus = lesson.video_status ?? 'pending_upload';
  return status === 'uploaded' || status === 'processing' || status === 'ready';
}

function moduleHasQuiz(quiz?: QuizDraft | null): boolean {
  return Boolean(quiz?.questions?.some((q) => q.question?.trim()));
}

function moduleSortableId(mod: ModuleDraft, index: number): string {
  return mod.id ?? `mod-${index}`;
}

function SortableModuleTab({
  id,
  index,
  mod,
  isActive,
  onSelect,
  disabled,
}: {
  id: string;
  index: number;
  mod: ModuleDraft;
  isActive: boolean;
  onSelect: () => void;
  disabled?: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
    disabled,
  });

  return (
    <button
      ref={setNodeRef}
      type="button"
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        zIndex: isDragging ? 10 : undefined,
      }}
      onClick={onSelect}
      {...attributes}
      {...listeners}
      className={cn(
        'max-w-[12rem] truncate px-4 py-2 rounded-full border text-sm font-medium transition-colors cursor-grab active:cursor-grabbing',
        isActive
          ? 'bg-primary text-on-primary border-primary'
          : 'bg-surface-container border-outline-variant text-on-surface-variant hover:border-primary/50'
      )}
    >
      {mod.title || `Module ${index + 1}`}
      {moduleHasQuiz(mod.quiz) && (
        <MaterialIcon name="quiz" size={14} className="inline ml-1 opacity-80" />
      )}
    </button>
  );
}



interface ModuleCurriculumEditorProps {

  curriculum: CourseCurriculumDraft;

  onChange: Dispatch<SetStateAction<CourseCurriculumDraft>>;

  courseId?: string;

  disabled?: boolean;

  uploading?: boolean;

  onUploadingChange?: (active: boolean) => void;

  onPersisted?: () => void;
  saveErrors?: CurriculumSaveError[];

}



function moduleToVideoDraft(module: ModuleDraft): CourseContentDraft {

  return {

    video_mode: 'playlist',

    lessons: module.lessons.length

      ? module.lessons

      : [{ title: '', order_index: 0, video_status: 'pending_upload', upload_progress: 0 }],

  };

}



export function ModuleCurriculumEditor({

  curriculum,

  onChange,

  courseId,

  disabled,

  uploading,

  onUploadingChange,

  onPersisted,
  saveErrors = [],

}: ModuleCurriculumEditorProps) {

  const [activeModuleIndex, setActiveModuleIndex] = useState(0);

  const [quizPanelOpen, setQuizPanelOpen] = useState(false);

  const [lessonChapters, setLessonChapters] = useState<Record<string, LessonChapter[]>>({});

  const [saveMsg, setSaveMsg] = useState('');

  const [savingChaptersId, setSavingChaptersId] = useState<string | null>(null);
  const [savingQuiz, setSavingQuiz] = useState(false);
  const [reorderingModules, setReorderingModules] = useState(false);
  const [reorderingLessons, setReorderingLessons] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const curriculumRef = useRef(curriculum);
  curriculumRef.current = curriculum;

  const activeModuleIndexRef = useRef(activeModuleIndex);
  activeModuleIndexRef.current = activeModuleIndex;

  const modules = curriculum.modules.length ? curriculum.modules : [emptyModule(0)];

  const activeModule = modules[activeModuleIndex] ?? modules[0];

  const moduleQuiz = activeModule.quiz ?? defaultQuizDraft();

  const hasUploadedVideo = activeModule.lessons.some(lessonUploadSucceeded);

  const moduleTriggerLessons = activeModule.lessons
    .filter((l) => l.id && l.video_asset_id)
    .map((l) => ({
      id: l.id!,
      title: l.title || 'Lesson',
      durationSeconds: l.video_duration_seconds ?? 0,
    }));

  const updateModules = (next: ModuleDraft[]) => onChange({ modules: next });

  const updateActiveModule = (patch: Partial<ModuleDraft>) => {
    onChange((prev) => {
      const mods = prev.modules.length ? prev.modules : [emptyModule(0)];
      const next = [...mods];
      next[activeModuleIndex] = { ...next[activeModuleIndex], ...patch };
      return { modules: next };
    });
  };

  const patchLesson = (lessonId: string, patch: Partial<LessonDraft>) => {
    onChange((prev) => ({
      modules: prev.modules.map((mod) => ({
        ...mod,
        lessons: mod.lessons.map((lesson) =>
          lesson.id === lessonId ? { ...lesson, ...patch } : lesson
        ),
      })),
    }));
  };

  const findSaveError = (
    type: CurriculumSaveError['type'],
    target?: { lessonId?: string; moduleId?: string }
  ) =>
    saveErrors.find((err) => {
      if (err.type !== type) return false;
      if (err.type === 'quiz') return err.moduleId === target?.moduleId || !target?.moduleId;
      if ('lessonId' in err) return err.lessonId === target?.lessonId;
      return false;
    })?.message;



  const addModule = () => {

    const next = [...modules, emptyModule(modules.length)];

    updateModules(next);

    setActiveModuleIndex(next.length - 1);

    setQuizPanelOpen(false);

  };



  const removeModule = (index: number) => {

    if (modules.length <= 1) return;

    const next = modules.filter((_, i) => i !== index);

    updateModules(next);

    setActiveModuleIndex(Math.max(0, index - 1));

    setQuizPanelOpen(false);

  };

  const handleLessonReorderComplete = async (lessons: LessonDraft[]) => {
    if (!courseId) return;

    const persistable = lessons.filter((lesson) => lesson.id);
    if (persistable.length === 0) return;

    setReorderingLessons(true);
    try {
      await reorderCourseContent(courseId, {
        sections: modules
          .filter((mod) => mod.id)
          .map((mod, index) => ({ id: mod.id!, order_index: index })),
        lessons: persistable.map((lesson, index) => ({
          id: lesson.id!,
          order_index: index,
        })),
      });
      setSaveMsg('Lesson order saved');
      setTimeout(() => setSaveMsg(''), 3000);
      onPersisted?.();
    } catch (err) {
      setSaveMsg(err instanceof Error ? err.message : 'Failed to save lesson order');
      setTimeout(() => setSaveMsg(''), 5000);
    } finally {
      setReorderingLessons(false);
    }
  };

  const handleModuleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = modules.findIndex((m, i) => moduleSortableId(m, i) === active.id);
    const newIndex = modules.findIndex((m, i) => moduleSortableId(m, i) === over.id);
    if (oldIndex < 0 || newIndex < 0) return;

    const reordered = arrayMove(modules, oldIndex, newIndex);
    updateModules(reordered);

    if (oldIndex === activeModuleIndex) {
      setActiveModuleIndex(newIndex);
    } else if (oldIndex < activeModuleIndex && newIndex >= activeModuleIndex) {
      setActiveModuleIndex(activeModuleIndex - 1);
    } else if (oldIndex > activeModuleIndex && newIndex <= activeModuleIndex) {
      setActiveModuleIndex(activeModuleIndex + 1);
    }

    if (!courseId || reordered.some((m) => !m.id)) return;

    setReorderingModules(true);
    try {
      await reorderCourseContent(courseId, {
        sections: reordered.map((m, i) => ({ id: m.id!, order_index: i })),
        lessons: reordered.flatMap((m) =>
          (m.lessons ?? [])
            .filter((l) => l.id)
            .map((l, li) => ({ id: l.id!, order_index: li }))
        ),
      });
      setSaveMsg('Module order saved');
      setTimeout(() => setSaveMsg(''), 3000);
      onPersisted?.();
    } catch (err) {
      setSaveMsg(err instanceof Error ? err.message : 'Failed to save module order');
      setTimeout(() => setSaveMsg(''), 5000);
    } finally {
      setReorderingModules(false);
    }
  };



  const loadModuleQuiz = async (sectionId: string) => {

    if (!courseId) return;

    try {

      const quiz = await getAdminSectionQuiz(courseId, sectionId);

      if (quiz) {

        updateActiveModule({
          quiz: {
            title: quiz.title,
            pass_score: quiz.pass_score,
            attempts_allowed: quiz.attempts_allowed,
            show_answers: quiz.show_answers ?? true,
            trigger_at_seconds: quiz.trigger_at_seconds ?? null,
            trigger_lesson_id: quiz.trigger_lesson_id ?? null,
            questions: quiz.questions,
          },
          quiz_saved: true,
          quiz_dirty: false,
        });

      }

    } catch {

      // module may be new

    }

  };



  const openQuizPanel = async () => {
    setQuizPanelOpen(true);

    if (!activeModule.quiz) {
      const lastLesson = [...activeModule.lessons]
        .reverse()
        .find((l) => l.id && l.video_asset_id);
      const defaultLessonId = lastLesson?.id ?? activeModule.lessons.at(-1)?.id ?? null;
      updateActiveModule({
        quiz: {
          ...defaultQuizDraft(),
          title: `${activeModule.title || 'Module'} Quiz`,
          questions: [defaultQuizDraft().questions[0]].map((q) => ({
            ...q,
            lesson_id: defaultLessonId,
          })),
        },
      });
    }

    if (activeModule.id && courseId) {

      await loadModuleQuiz(activeModule.id);

    }

  };



  const saveModuleQuiz = async () => {
    if (!courseId || !activeModule.id) return;

    const quiz = activeModule.quiz ?? defaultQuizDraft();

    setSavingQuiz(true);
    try {
      await saveAdminSectionQuiz(courseId, activeModule.id, {
        title: quiz.title,
        pass_score: quiz.pass_score,
        attempts_allowed: quiz.attempts_allowed,
        show_answers: quiz.show_answers ?? true,
        trigger_at_seconds: quiz.trigger_at_seconds ?? null,
        trigger_lesson_id: quiz.trigger_lesson_id ?? null,
        questions: quiz.questions,
      });
      updateActiveModule({ quiz_saved: true, quiz_dirty: false });
      setSaveMsg('Module quiz saved');
      setTimeout(() => setSaveMsg(''), 3000);
    } catch (err) {
      setSaveMsg(err instanceof Error ? err.message : 'Failed to save quiz');
      setTimeout(() => setSaveMsg(''), 5000);
    } finally {
      setSavingQuiz(false);
    }
  };

  useEffect(() => {
    if (!courseId || !activeModule.id || moduleHasQuiz(activeModule.quiz)) return;
    void loadModuleQuiz(activeModule.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load when switching saved modules
  }, [activeModuleIndex, activeModule.id, courseId]);

  const buildModuleSyncPayload = (lessonIndex: number, lessonPatch: LessonDraft) => {
    const mods = [...curriculumRef.current.modules];
    const mod = { ...(mods[activeModuleIndex] ?? mods[0]) };
    mod.lessons = mod.lessons.map((lesson, i) =>
      i === lessonIndex ? { ...lesson, ...lessonPatch } : lesson
    );
    mods[activeModuleIndex] = mod;
    return curriculumToSyncPayload({ modules: mods });
  };

  const handlePersistedCourse = (course: Course) => {
    onChange((prev) => mergeCurriculumFromCourse(prev, course));
  };

  const saveLessonChaptersForLesson = async (lesson: LessonDraft, _index: number) => {
    if (!courseId || !lesson.id) return;
    const chapters = lesson.chapters ?? lessonChapters[lesson.id] ?? [];
    setSavingChaptersId(lesson.id);
    try {
      await saveLessonChapters(courseId, lesson.id, chapters);
      setLessonChapters((prev) => ({ ...prev, [lesson.id!]: chapters }));
      patchLesson(lesson.id, {
        chapters,
        chapters_saved: true,
        chapters_dirty: false,
      });
      setSaveMsg('Timeline segments saved');
      setTimeout(() => setSaveMsg(''), 3000);
    } catch (err) {
      setSaveMsg(err instanceof Error ? err.message : 'Failed to save timeline');
      setTimeout(() => setSaveMsg(''), 5000);
    } finally {
      setSavingChaptersId(null);
    }
  };



  const hydrateLessonChapters = async (lessonId: string) => {
    if (!courseId || lessonChapters[lessonId]) return;
    try {
      const ch = await getLessonChapters(courseId, lessonId, true);
      setLessonChapters((prev) => ({ ...prev, [lessonId]: ch }));
      if (ch.length > 0) {
        patchLesson(lessonId, {
          chapters: ch,
          chapters_saved: true,
          chapters_dirty: false,
        });
      }
    } catch {
      setLessonChapters((prev) => ({ ...prev, [lessonId]: [] }));
    }
  };

  useEffect(() => {
    if (!courseId) return;
    for (const lesson of activeModule.lessons) {
      if (!lesson.id || !lesson.video_asset_id) continue;
      if (lesson.chapters_dirty) continue;
      if ((lesson.chapters?.length ?? 0) > 0) continue;
      void hydrateLessonChapters(lesson.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hydrate per active module lessons
  }, [courseId, activeModuleIndex, activeModule.id]);



  return (

    <div className="space-y-6">

      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={(event) => void handleModuleDragEnd(event)}
      >
        <SortableContext
          items={modules.map((m, i) => moduleSortableId(m, i))}
          strategy={horizontalListSortingStrategy}
        >
          <div className="flex flex-wrap gap-2 items-center">
            {modules.map((mod, index) => (
              <SortableModuleTab
                key={moduleSortableId(mod, index)}
                id={moduleSortableId(mod, index)}
                index={index}
                mod={mod}
                isActive={index === activeModuleIndex}
                disabled={disabled || reorderingModules}
                onSelect={() => {
                  setActiveModuleIndex(index);
                  setQuizPanelOpen(false);
                }}
              />
            ))}

        <button

          type="button"

          onClick={addModule}

          disabled={disabled}

          className="px-3 py-2 rounded-full border border-dashed border-outline-variant text-on-surface-variant hover:border-primary text-sm flex items-center gap-1"

        >

          <MaterialIcon name="add" size={16} />

          Add module

        </button>
          </div>
        </SortableContext>
      </DndContext>



      <div className="bg-surface-container-low border border-outline-variant rounded-xl p-4 space-y-4">

        <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between">

          <div className="form-field flex-1">

            <label className="form-label">Module name (section)</label>

            <input

              className="form-input-dark"

              value={activeModule.title}

              disabled={disabled}

              onChange={(e) => updateActiveModule({ title: e.target.value })}

            />

          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">

            <button

              type="button"

              onClick={() => void openQuizPanel()}

              className={cn(

                'px-4 py-2 rounded-lg border text-sm font-medium flex items-center gap-2 transition-colors',

                moduleHasQuiz(activeModule.quiz)

                  ? 'border-primary text-primary bg-primary/10'

                  : 'border-outline-variant text-on-surface-variant hover:border-primary hover:text-primary',

                !hasUploadedVideo && 'opacity-80'

              )}

            >

              <MaterialIcon name="quiz" size={18} />

              {moduleHasQuiz(activeModule.quiz) ? 'Edit module quiz' : 'Add quiz'}

            </button>

            {modules.length > 1 && (

              <button

                type="button"

                disabled={disabled}

                onClick={() => removeModule(activeModuleIndex)}

                className="text-sm text-destructive hover:underline"

              >

                Remove module

              </button>

            )}

          </div>

        </div>



        {!hasUploadedVideo && (
          <p className="text-xs text-on-surface-variant">
            Upload a lesson video to set quiz unlock on the video timeline.
          </p>
        )}



        <CourseVideoEditor

          value={moduleToVideoDraft(activeModule)}

          onChange={(draftOrFn) => {
            onChange((prev) => {
              const moduleIndex = activeModuleIndexRef.current;
              const mods = prev.modules.length ? [...prev.modules] : [emptyModule(0)];
              const mod = mods[moduleIndex] ?? mods[0];
              const base = moduleToVideoDraft(mod);
              const draft =
                typeof draftOrFn === 'function' ? draftOrFn(base) : draftOrFn;
              mods[moduleIndex] = {
                ...mod,
                lessons: draft.lessons.map((lesson, i) => ({
                  ...lesson,
                  order_index: i,
                })),
              };
              return { modules: mods };
            });
          }}

          courseId={courseId}

          disabled={disabled || reorderingLessons}

          uploading={uploading}

          onUploadingChange={onUploadingChange}

          onPersisted={onPersisted}

          onLessonReorderComplete={courseId ? handleLessonReorderComplete : undefined}

          hideModeSelector

          lessonLabel="Lesson"

          showLessonTimeline
          showLessonLearning
          showLessonTitle

          onSaveLessonChapters={saveLessonChaptersForLesson}

          savingChaptersLessonId={savingChaptersId}

          getChaptersSaveError={(lessonId) =>
            findSaveError('timeline', { lessonId })
          }
          getNotesSaveError={(lessonId) => findSaveError('notes', { lessonId })}
          getResourcesSaveError={(lessonId) =>
            findSaveError('resources', { lessonId })
          }
          onLessonNotesDirty={(lessonId) =>
            patchLesson(lessonId, { notes_dirty: true, notes_saved: false })
          }
          onLessonNotesSaved={(lessonId) =>
            patchLesson(lessonId, { notes_dirty: false, notes_saved: true })
          }
          onLessonResourcesDirty={(lessonId) =>
            patchLesson(lessonId, { resources_dirty: true, resources_saved: false })
          }
          onLessonResourcesSaved={(lessonId) =>
            patchLesson(lessonId, { resources_dirty: false, resources_saved: true })
          }

          getModuleSyncPayload={courseId ? buildModuleSyncPayload : undefined}

          onPersistedCourse={courseId ? handlePersistedCourse : undefined}

        />

      </div>



      {quizPanelOpen && (
        <div className="border border-[#262626] rounded-xl overflow-hidden bg-[#0F0F0F]">
          <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[#262626] bg-surface-container/30">
            <div className="min-w-0">
              <h4 className="font-text-base text-text-base text-on-surface font-semibold truncate">
                {activeModule.title || `Module ${activeModuleIndex + 1}`}
              </h4>
              <p className="text-xs text-on-surface-variant mt-0.5">
                One quiz per module — shown after students finish the lessons.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setQuizPanelOpen(false)}
              className="shrink-0 p-1.5 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors"
              aria-label="Close quiz panel"
            >
              <MaterialIcon name="close" size={20} />
            </button>
          </div>

          <div className="p-4 pb-6 max-h-[min(70vh,640px)] overflow-y-auto">
            <QuizCreator
              value={moduleQuiz}
              onChange={(q) =>
                updateActiveModule({ quiz: q, quiz_dirty: true, quiz_saved: false })
              }
              disabled={disabled}
              heading="Module quiz"
              moduleTriggerLessons={
                moduleTriggerLessons.length ? moduleTriggerLessons : undefined
              }
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-[#262626] bg-surface-container/20">
            {activeModule.id && courseId ? (
              <ActionButton
                disabled={disabled}
                loading={savingQuiz}
                loadingText="Saving…"
                onClick={() => void saveModuleQuiz()}
                className="px-6 py-2 rounded-lg text-sm"
              >
                Save module quiz
              </ActionButton>
            ) : courseId ? (
              <p className="text-xs text-on-surface-variant">
                Save curriculum first so this module exists, then save the quiz.
              </p>
            ) : (
              <p className="text-xs text-on-surface-variant">
                Quiz edits are kept in your draft and save when you finish creating the course.
              </p>
            )}
            <div className="flex flex-col items-end gap-1">
              {findSaveError('quiz', { moduleId: activeModule.id }) && (
                <p className="text-xs text-destructive text-right max-w-sm">
                  {findSaveError('quiz', { moduleId: activeModule.id })}
                </p>
              )}
              {saveMsg && (
                <span className="text-xs text-primary">{saveMsg}</span>
              )}
            </div>
          </div>
        </div>
      )}



      {saveMsg && !quizPanelOpen && (
        <p className="font-text-sm text-text-sm text-primary">{saveMsg}</p>
      )}

    </div>

  );

}


