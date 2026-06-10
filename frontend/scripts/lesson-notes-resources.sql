-- Lesson notes, key takeaways, and downloadable resources
-- Safe to run multiple times (idempotent)

-- Per-lesson instructor notes shown in Overview / Notes tabs
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS instructor_notes TEXT;
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS key_takeaways JSONB DEFAULT '[]'::jsonb;

-- Downloadable lesson resources (PDF, slides, etc.)
CREATE TABLE IF NOT EXISTS lesson_resources (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lesson_id UUID NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    file_url TEXT NOT NULL,
    file_type TEXT,
    file_size_bytes BIGINT,
    position INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_lesson_resources_lesson
    ON lesson_resources(lesson_id, position);

-- Lesson resources storage bucket (required for PDF/slide uploads)
-- Or run the full script: frontend/scripts/setup-storage.sql
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'lesson-resources',
  'lesson-resources',
  true,
  52428800,
  ARRAY[
    'application/pdf',
    'application/zip',
    'application/x-zip-compressed',
    'text/plain',
    'text/markdown',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.ms-powerpoint',
    'application/octet-stream'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Public read lesson resources" ON storage.objects;
CREATE POLICY "Public read lesson resources"
ON storage.objects FOR SELECT
USING (bucket_id = 'lesson-resources');
