/** Mirrors backend/app/services/storage_service.py limits */
export const MAX_THUMBNAIL_BYTES = 5 * 1024 * 1024;
export const MAX_THUMBNAIL_MB = 5;

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const ALLOWED_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif']);

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function validateThumbnailFile(file: File): string | null {
  const ext = file.name.includes('.') ? file.name.split('.').pop()!.toLowerCase() : '';
  const mimeOk = file.type ? ALLOWED_MIME_TYPES.has(file.type) : false;
  const extOk = ALLOWED_EXTENSIONS.has(ext);

  if (!mimeOk && !extOk) {
    return 'Thumbnail must be JPEG, PNG, WebP, or GIF.';
  }

  if (file.size > MAX_THUMBNAIL_BYTES) {
    return `This image is ${formatFileSize(file.size)}. Maximum size is ${MAX_THUMBNAIL_MB} MB.`;
  }

  return null;
}
