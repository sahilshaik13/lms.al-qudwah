/** Build a safe in-app return path (must start with `/`, no protocol). */
export function sanitizeReturnPath(path: string | null | undefined): string | null {
  if (!path || !path.startsWith('/') || path.startsWith('//')) {
    return null;
  }
  return path;
}

/** Read `redirect` or legacy `next` from auth-related query strings. */
export function getReturnPathFromSearchParams(
  params: Pick<URLSearchParams, 'get'>
): string | null {
  return (
    sanitizeReturnPath(params.get('redirect')) ?? sanitizeReturnPath(params.get('next'))
  );
}

export function buildCourseEnrollmentReturnPath(
  courseId: string,
  options?: { resumePurchase?: boolean }
): string {
  const params = new URLSearchParams();
  params.set('enroll', courseId);
  if (options?.resumePurchase) {
    params.set('buy', '1');
  }
  return `/courses?${params.toString()}`;
}

export function buildLoginUrl(returnPath: string): string {
  return `/auth/login?redirect=${encodeURIComponent(returnPath)}`;
}

export function buildSignupUrl(returnPath: string): string {
  return `/auth/signup?redirect=${encodeURIComponent(returnPath)}`;
}
