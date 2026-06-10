import type { LessonDraft } from '@/components/course-video-editor';
import type { Course } from '@/lib/types';
import type { LessonChapter, QuizQuestion } from '@/lib/types';

export interface QuizDraft {
  title: string;
  pass_score: number;
  attempts_allowed: number;
  show_answers: boolean;
  trigger_at_seconds?: number | null;
  trigger_lesson_id?: string | null;
  questions: QuizQuestion[];
}

export interface ModuleDraft {
  id?: string;
  title: string;
  order_index: number;
  lessons: LessonDraft[];
  quiz?: QuizDraft | null;
  quiz_dirty?: boolean;
  quiz_saved?: boolean;
}

export type CurriculumSaveError =
  | {
      type: 'timeline';
      moduleTitle: string;
      lessonId?: string;
      lessonTitle: string;
      message: string;
    }
  | { type: 'quiz'; moduleTitle: string; moduleId?: string; message: string }
  | {
      type: 'notes';
      moduleTitle: string;
      lessonId?: string;
      lessonTitle: string;
      message: string;
    }
  | {
      type: 'resources';
      moduleTitle: string;
      lessonId?: string;
      lessonTitle: string;
      message: string;
    }
  | { type: 'sync'; message: string };

export interface CurriculumExtrasValidation {
  ok: boolean;
  errors: CurriculumSaveError[];
  summary: string | null;
}

export interface CourseCurriculumDraft {
  modules: ModuleDraft[];
}

export function emptyModule(orderIndex = 0): ModuleDraft {
  return {
    title: `Module ${orderIndex + 1}`,
    order_index: orderIndex,
    lessons: [{ title: '', order_index: 0, video_status: 'pending_upload', upload_progress: 0 }],
  };
}

export function emptyCurriculumDraft(): CourseCurriculumDraft {
  return { modules: [emptyModule(0)] };
}

export function courseToCurriculumDraft(course: Course): CourseCurriculumDraft {
  const sections = course.sections ?? [];
  if (!sections.length) {
    return emptyCurriculumDraft();
  }

  return {
    modules: sections.map((section, sectionIndex) => ({
      id: section.id,
      title: section.title,
      order_index: section.order_index ?? sectionIndex,
      quiz: undefined,
      lessons:
        section.lessons?.map((lesson, index) => ({
          id: lesson.id,
          title: lesson.title,
          video_asset_id: lesson.video_asset_id ?? undefined,
          video_status: lesson.video_status ?? (lesson.video_asset_id ? 'ready' : 'pending_upload'),
          video_duration_seconds: lesson.video_duration_seconds ?? undefined,
          video_max_height: lesson.video_max_height ?? undefined,
          description: lesson.description,
          order_index: lesson.order_index ?? index,
          upload_progress: lesson.video_status === 'ready' ? 100 : 0,
          chapters: lesson.chapters ?? [],
          chapters_saved: Boolean(lesson.id && (lesson.chapters?.length ?? 0) > 0),
          chapters_dirty: false,
          notes_saved: Boolean(lesson.id),
          notes_dirty: false,
          resources_saved: Boolean(lesson.id),
          resources_dirty: false,
        })) ?? [
          { title: '', order_index: 0, video_status: 'pending_upload', upload_progress: 0 },
        ],
    })),
  };
}

export function validateCurriculumDraft(curriculum: CourseCurriculumDraft): string | null {
  const filled = curriculum.modules.flatMap((m) => m.lessons).filter((l) => l.video_asset_id);
  if (!filled.length) {
    return 'Upload at least one lesson video inside a module';
  }
  for (const lesson of filled) {
    if (lesson.video_status && lesson.video_status !== 'ready') {
      return `"${lesson.title || 'Lesson'}" is still processing — wait for Ready before continuing`;
    }
  }
  return null;
}

function lessonReady(lesson: LessonDraft): boolean {
  return Boolean(
    lesson.video_asset_id &&
      (!lesson.video_status || lesson.video_status === 'ready')
  );
}

function moduleHasQuizDraft(quiz?: QuizDraft | null): boolean {
  return Boolean(quiz?.questions?.some((q) => q.question?.trim()));
}

export function validateCurriculumExtrasSaved(
  curriculum: CourseCurriculumDraft,
  options?: { requireCourseIds?: boolean }
): CurriculumExtrasValidation {
  const errors: CurriculumSaveError[] = [];
  const requireIds = options?.requireCourseIds ?? true;

  for (const module of curriculum.modules) {
    const moduleTitle = module.title?.trim() || `Module ${(module.order_index ?? 0) + 1}`;

    if (moduleHasQuizDraft(module.quiz) || module.quiz_dirty) {
      if (!module.quiz_saved) {
        errors.push({
          type: 'quiz',
          moduleTitle,
          moduleId: module.id,
          message: `Save the module quiz for "${moduleTitle}" before continuing.`,
        });
      }
    }

    for (const lesson of module.lessons) {
      if (!lessonReady(lesson)) continue;

      const lessonTitle = lesson.title?.trim() || 'Lesson';

      if (requireIds && !lesson.id) {
        errors.push({
          type: 'sync',
          message: `Lesson "${lessonTitle}" is not synced yet — wait for the video to finish uploading and saving.`,
        });
        continue;
      }

      const hasTimeline =
        (lesson.chapters?.length ?? 0) > 0 || lesson.chapters_dirty;
      if (hasTimeline && !lesson.chapters_saved) {
        errors.push({
          type: 'timeline',
          moduleTitle,
          lessonId: lesson.id,
          lessonTitle,
          message: `Save timeline segments for "${lessonTitle}" in ${moduleTitle}.`,
        });
      }

      if (lesson.notes_dirty && !lesson.notes_saved) {
        errors.push({
          type: 'notes',
          moduleTitle,
          lessonId: lesson.id,
          lessonTitle,
          message: `Save notes for "${lessonTitle}" in ${moduleTitle}.`,
        });
      }

      if (lesson.resources_dirty && !lesson.resources_saved) {
        errors.push({
          type: 'resources',
          moduleTitle,
          lessonId: lesson.id,
          lessonTitle,
          message: `Save resources for "${lessonTitle}" in ${moduleTitle}.`,
        });
      }
    }
  }

  if (!errors.length) {
    return { ok: true, errors: [], summary: null };
  }

  const summary =
    errors.length === 1
      ? errors[0].message
      : `${errors.length} items need to be saved before you can continue. See highlighted save buttons below.`;

  return { ok: false, errors, summary };
}

/** Merge server section/lesson IDs after a content sync without wiping local draft fields. */
export function mergeCurriculumFromCourse(
  curriculum: CourseCurriculumDraft,
  course: Course
): CourseCurriculumDraft {
  const server = courseToCurriculumDraft(course);

  const modules = curriculum.modules.map((mod, mi) => {
    const serverMod =
      server.modules.find((s) => mod.id && s.id === mod.id) ??
      server.modules.find((s) => s.title === mod.title.trim()) ??
      server.modules[mi];

    if (!serverMod) return mod;

    const lessons = mod.lessons.map((lesson, li) => {
      const serverLesson =
        serverMod.lessons.find((sl) => lesson.id && sl.id === lesson.id) ??
        serverMod.lessons.find(
          (sl) =>
            lesson.video_asset_id &&
            sl.video_asset_id &&
            sl.video_asset_id === lesson.video_asset_id
        ) ??
        serverMod.lessons[li];

      if (!serverLesson) return lesson;

      const serverChapters = serverLesson.chapters ?? [];
      const mergedChapters = lesson.chapters_dirty
        ? lesson.chapters
        : serverChapters.length > 0
          ? serverChapters
          : lesson.chapters;

      return {
        ...lesson,
        id: serverLesson.id ?? lesson.id,
        video_status: lesson.video_status ?? serverLesson.video_status,
        video_duration_seconds:
          lesson.video_duration_seconds ?? serverLesson.video_duration_seconds,
        video_max_height: lesson.video_max_height ?? serverLesson.video_max_height,
        chapters: mergedChapters,
        chapters_saved: lesson.chapters_dirty
          ? lesson.chapters_saved
          : serverChapters.length > 0 || Boolean(lesson.chapters_saved),
        chapters_dirty: lesson.chapters_dirty ?? false,
      };
    });

    return {
      ...mod,
      id: serverMod.id ?? mod.id,
      lessons,
      quiz: mod.quiz,
    };
  });

  return { modules };
}

export function curriculumToSyncPayload(curriculum: CourseCurriculumDraft) {
  return {
    video_mode: 'module' as const,
    sections: curriculum.modules
      .filter((m) => m.lessons.some((l) => l.video_asset_id))
      .map((module, index) => ({
        id: module.id,
        title: module.title.trim() || `Module ${index + 1}`,
        order_index: module.order_index ?? index,
        lessons: module.lessons
          .filter((l) => l.video_asset_id)
          .map((lesson, lessonIndex) => ({
            id: lesson.id,
            title: lesson.title.trim() || `Lesson ${lessonIndex + 1}`,
            video_asset_id: lesson.video_asset_id,
            video_status: lesson.video_status,
            video_duration_seconds: lesson.video_duration_seconds,
            video_max_height: lesson.video_max_height,
            description: lesson.description?.trim() || undefined,
            order_index: lesson.order_index ?? lessonIndex,
          })),
      })),
  };
}

export function countCurriculumLessons(curriculum: CourseCurriculumDraft): number {
  return curriculum.modules.reduce(
    (sum, m) => sum + m.lessons.filter((l) => l.video_asset_id).length,
    0
  );
}

export function totalCurriculumDuration(curriculum: CourseCurriculumDraft): number {
  return curriculum.modules
    .flatMap((m) => m.lessons)
    .reduce((sum, l) => sum + (l.video_duration_seconds ?? 0), 0);
}

function hasQuizContent(quiz?: QuizDraft | null): boolean {
  return Boolean(quiz?.questions?.some((q) => q.question?.trim()));
}

/** Save module quizzes and lesson timeline segments after sync. */
export async function persistCurriculumLessonExtras(
  course: Course,
  curriculum: CourseCurriculumDraft
): Promise<void> {
  const { saveAdminSectionQuiz, saveLessonChapters } = await import('@/lib/data-api');

  const serverSections = course.sections ?? [];

  for (const module of curriculum.modules) {
    const serverSection = serverSections.find(
      (s) =>
        (module.id && s.id === module.id) ||
        s.title === module.title.trim()
    );
    if (!serverSection?.id) continue;

    const quiz = module.quiz;
    if (hasQuizContent(quiz)) {
      await saveAdminSectionQuiz(course.id, serverSection.id, {
        title: quiz!.title,
        pass_score: quiz!.pass_score,
        attempts_allowed: quiz!.attempts_allowed,
        show_answers: quiz!.show_answers ?? true,
        trigger_at_seconds: quiz!.trigger_at_seconds ?? null,
        trigger_lesson_id: quiz!.trigger_lesson_id ?? null,
        questions: quiz!.questions,
      });
    }

    const serverLessons = serverSection.lessons ?? [];
    for (const draft of module.lessons.filter((l) => l.video_asset_id)) {
      const serverLesson = serverLessons.find(
        (sl) =>
          (draft.id && sl.id === draft.id) ||
          (draft.video_asset_id && sl.video_asset_id === draft.video_asset_id)
      );
      if (!serverLesson?.id) continue;
      const chapters = draft.chapters ?? [];
      if (chapters.length) {
        await saveLessonChapters(course.id, serverLesson.id, chapters);
      }
    }
  }
}
