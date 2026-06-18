const MAX_BYTES = 800 * 1024;
const ACCEPTED_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png']);
const ACCEPTED_EXT = /\.(jpe?g|png)$/i;

export const PROFILE_PICTURE_ACCEPT = 'image/jpeg,image/png,.jpg,.jpeg,.png';

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read image file'));
    reader.readAsDataURL(file);
  });
}

export function validateProfileImageFile(file: File): void {
  const typeOk = ACCEPTED_TYPES.has(file.type.toLowerCase());
  const extOk = ACCEPTED_EXT.test(file.name);
  if (!typeOk && !extOk) {
    throw new Error('Only JPG, JPEG, and PNG images are supported');
  }
  if (file.size > MAX_BYTES) {
    throw new Error('Image must be 800KB or smaller');
  }
}

/** Trace a raster photo to SVG (vector) for crisp, lightweight avatars. */
export async function convertImageFileToSvg(file: File): Promise<string> {
  validateProfileImageFile(file);
  const dataUrl = await readFileAsDataUrl(file);
  const ImageTracer = (await import('imagetracerjs')).default;

  return new Promise((resolve, reject) => {
    try {
      ImageTracer.imageToSVG(
        dataUrl,
        (svg: string) => {
          if (!svg?.trim().toLowerCase().startsWith('<svg')) {
            reject(new Error('Could not convert image to SVG'));
            return;
          }
          resolve(svg);
        },
        {
          ltres: 0.25,
          qtres: 0.25,
          pathomit: 0,
          colorsampling: 2,
          numberofcolors: 128,
          mincolorratio: 0.01,
          colorquantcycles: 4,
          scale: 2,
          strokewidth: 0,
          linefilter: false,
          viewbox: true,
          desc: false,
        }
      );
    } catch (error) {
      reject(error instanceof Error ? error : new Error('Conversion failed'));
    }
  });
}

export function profileSvgToDataUrl(svg: string | null | undefined): string | null {
  if (!svg?.trim()) return null;
  const trimmed = svg.trim();
  if (trimmed.startsWith('data:image/svg+xml')) return trimmed;
  try {
    if (typeof btoa !== 'undefined') {
      return `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(trimmed)))}`;
    }
  } catch {
    // fall through
  }
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(trimmed)}`;
}

export function resolveDisplayName(fullName?: string | null, email?: string | null): string {
  const trimmed = fullName?.trim();
  if (trimmed) return trimmed;

  const localPart = email?.split('@')[0]?.replace(/[._+-]/g, ' ').trim();
  if (localPart) {
    return localPart
      .split(/\s+/)
      .filter(Boolean)
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
      .join(' ');
  }

  return 'Student';
}

export function profileInitials(name: string | null | undefined, email?: string): string {
  const source = resolveDisplayName(name, email);
  if (source === 'Student') return '?';
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}
