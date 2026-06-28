'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ImagePlus, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { normalizeThumbnailUrl, resolveCourseThumbnailUrl } from '@/lib/thumbnail-url';
import { MAX_THUMBNAIL_MB, validateThumbnailFile } from '@/lib/thumbnail-validation';

interface CourseThumbnailUploadProps {
  courseTitle?: string;
  thumbnailUrl?: string | null;
  fallbackThumbnailUrl?: string | null;
  pendingFile: File | null;
  onPendingFileChange: (file: File | null) => void;
  onUseFallbackThumbnail?: () => void;
  uploading?: boolean;
  disabled?: boolean;
}

export function CourseThumbnailUpload({
  courseTitle,
  thumbnailUrl,
  fallbackThumbnailUrl,
  pendingFile,
  onPendingFileChange,
  onUseFallbackThumbnail,
  uploading = false,
  disabled = false,
}: CourseThumbnailUploadProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  const pendingPreview = useMemo(
    () => (pendingFile ? URL.createObjectURL(pendingFile) : null),
    [pendingFile]
  );

  useEffect(() => {
    return () => {
      if (pendingPreview) URL.revokeObjectURL(pendingPreview);
    };
  }, [pendingPreview]);

  const displayUrl =
    pendingPreview ||
    (courseTitle
      ? resolveCourseThumbnailUrl(courseTitle, thumbnailUrl)
      : normalizeThumbnailUrl(thumbnailUrl)) ||
    normalizeThumbnailUrl(fallbackThumbnailUrl) ||
    null;
  const isFallback =
    !pendingPreview && !thumbnailUrl && Boolean(fallbackThumbnailUrl) && displayUrl === fallbackThumbnailUrl;

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    event.target.value = '';

    if (!file) {
      setValidationError(null);
      onPendingFileChange(null);
      return;
    }

    const error = validateThumbnailFile(file);
    if (error) {
      setValidationError(error);
      return;
    }

    setValidationError(null);
    onPendingFileChange(file);
  };

  return (
    <div className="space-y-3">
      <Label>Course thumbnail</Label>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        <div className="relative h-36 w-full max-w-xs overflow-hidden rounded-lg border bg-muted">
          {displayUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={displayUrl} alt="Course thumbnail preview" className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
              No thumbnail yet
            </div>
          )}
        </div>

        <div className="space-y-2">
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            className="hidden"
            onChange={handleFileChange}
            disabled={disabled || uploading}
          />
          <Button
            type="button"
            variant="outline"
            onClick={() => inputRef.current?.click()}
            disabled={disabled || uploading}
          >
            <ImagePlus className="mr-2 h-4 w-4" />
            {pendingFile ? 'Change image' : 'Upload image'}
          </Button>
          {pendingFile && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onPendingFileChange(null)}
              disabled={disabled || uploading}
            >
              Clear selection
            </Button>
          )}
          {onUseFallbackThumbnail && fallbackThumbnailUrl && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onUseFallbackThumbnail}
              disabled={disabled || uploading}
            >
              <RotateCcw className="mr-2 h-4 w-4" />
              Use video thumbnail
            </Button>
          )}
          {validationError ? (
            <p className="text-xs text-destructive max-w-sm" role="alert">
              {validationError}
            </p>
          ) : (
            <p className="text-xs text-muted-foreground max-w-sm">
              {isFallback
                ? 'Using fallback video thumbnail. Upload an image to replace it.'
                : `Optional. JPEG, PNG, WebP, or GIF — max ${MAX_THUMBNAIL_MB} MB.`}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
