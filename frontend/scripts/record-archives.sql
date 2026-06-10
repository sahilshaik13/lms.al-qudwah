-- =============================================================================
-- Record archives — store deleted courses & removed students
-- Run in: Supabase Dashboard → SQL Editor
-- Safe to re-run.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.record_archives (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  archive_type TEXT NOT NULL CHECK (archive_type IN ('course', 'student')),
  entity_id UUID NOT NULL,
  title TEXT NOT NULL,
  snapshot JSONB NOT NULL DEFAULT '{}',
  stats JSONB NOT NULL DEFAULT '{}',
  deleted_by UUID NOT NULL REFERENCES public.users(id),
  deleted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_record_archives_type
  ON public.record_archives (archive_type, deleted_at DESC);

CREATE INDEX IF NOT EXISTS idx_record_archives_entity
  ON public.record_archives (entity_id);

-- Writes via FastAPI backend only — no client RLS policies required.

-- Verify
-- SELECT archive_type, title, deleted_at FROM public.record_archives ORDER BY deleted_at DESC LIMIT 10;
