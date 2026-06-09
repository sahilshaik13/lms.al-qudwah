'use client';

import { useEffect, useState, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { resetPassword } from '@/lib/api-client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';

function parseRecoverySession(searchParams: URLSearchParams) {
  const tokenHash =
    searchParams.get('token_hash') ||
    searchParams.get('token') ||
    undefined;

  if (tokenHash) {
    return { token_hash: tokenHash };
  }

  if (typeof window === 'undefined') {
    return null;
  }

  const hash = window.location.hash.startsWith('#')
    ? window.location.hash.slice(1)
    : window.location.hash;
  if (!hash) {
    return null;
  }

  const hashParams = new URLSearchParams(hash);
  const accessToken = hashParams.get('access_token') || undefined;
  const refreshToken = hashParams.get('refresh_token') || undefined;
  const type = hashParams.get('type');

  if (accessToken && refreshToken && (!type || type === 'recovery')) {
    return { access_token: accessToken, refresh_token: refreshToken };
  }

  return null;
}

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [sessionReady, setSessionReady] = useState(false);
  const [accessToken, setAccessToken] = useState<string | undefined>();
  const [refreshToken, setRefreshToken] = useState<string | undefined>();
  const [tokenHash, setTokenHash] = useState<string | undefined>();
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const session = parseRecoverySession(searchParams);
    if (!session) {
      setError('This reset link is invalid or has expired. Request a new one.');
      setSessionReady(false);
      return;
    }
    if ('token_hash' in session && session.token_hash) {
      setTokenHash(session.token_hash);
    } else {
      setAccessToken(session.access_token);
      setRefreshToken(session.refresh_token);
    }
    setSessionReady(true);
    setError('');
  }, [searchParams]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (password.length < 6) {
      setError('Password must be at least 6 characters');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    setLoading(true);
    try {
      const response = await resetPassword({
        password,
        access_token: accessToken,
        refresh_token: refreshToken,
        token_hash: tokenHash,
      });
      setSuccess(response.message);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not reset password');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-4">
      <Card className="w-full max-w-md p-6 space-y-6">
        <div className="space-y-2 text-center">
          <h1 className="text-2xl font-bold">Reset password</h1>
          <p className="text-muted-foreground">Choose a new password for your account.</p>
        </div>

        {success && (
          <Alert>
            <AlertDescription>{success}</AlertDescription>
          </Alert>
        )}

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {sessionReady && !success && (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="password">New password</Label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
                autoComplete="new-password"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirmPassword">Confirm new password</Label>
              <Input
                id="confirmPassword"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                minLength={6}
                autoComplete="new-password"
              />
            </div>
            <Button
              type="submit"
              className="w-full bg-blue-600 hover:bg-blue-700"
              disabled={loading}
            >
              {loading ? 'Updating...' : 'Update password'}
            </Button>
          </form>
        )}

        {!sessionReady && !success && (
          <div className="text-center">
            <Link
              href="/auth/forgot-password"
              className="text-blue-600 hover:text-blue-700 font-medium text-sm"
            >
              Request a new reset link
            </Link>
          </div>
        )}

        <div className="text-center text-sm">
          <Link href="/auth/login" className="text-blue-600 hover:text-blue-700 font-medium">
            Back to sign in
          </Link>
        </div>
      </Card>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center">Loading...</div>
      }
    >
      <ResetPasswordForm />
    </Suspense>
  );
}
