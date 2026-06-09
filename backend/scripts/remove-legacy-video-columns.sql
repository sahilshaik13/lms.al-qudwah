-- Remove legacy YouTube columns (videos use Bunny Stream only).
-- Safe to run multiple times.

ALTER TABLE lessons DROP COLUMN IF EXISTS youtube_url;
ALTER TABLE lessons DROP COLUMN IF EXISTS youtube_video_id;
ALTER TABLE lessons DROP COLUMN IF EXISTS youtube_embed_url;
