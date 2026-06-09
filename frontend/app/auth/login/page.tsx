'use client';

import { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import {
  getLoginMethods,
  sendPhoneOtp,
  LoginMethod,
  LoginMethodInfo,
} from '@/lib/api-client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { signInWithMethod, isAuthenticated, loading: authLoading, user } = useAuth();

  const [phase, setPhase] = useState<'email' | 'method'>('email');
  const [email, setEmail] = useState('');
  const [methods, setMethods] = useState<LoginMethodInfo[]>([]);
  const [selectedMethod, setSelectedMethod] = useState<LoginMethod>('email_password');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [phoneOtp, setPhoneOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (searchParams.get('registered') === '1') {
      setSuccess('Account created. Sign in with your chosen login method.');
    }
  }, [searchParams]);

  useEffect(() => {
    if (authLoading || !isAuthenticated) return;
    const redirect = searchParams.get('redirect');
    if (redirect && redirect.startsWith('/')) {
      router.replace(redirect);
      return;
    }
    router.replace(user?.role === 'admin' ? '/admin' : '/dashboard');
  }, [isAuthenticated, authLoading, user, router, searchParams]);

  const visibleMethods = methods.filter((m) => m.enabled);

  const handleLoadMethods = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const response = await getLoginMethods(email);
      const enabled = response.methods.filter((m) => m.enabled);
      if (enabled.length === 0) {
        setError('No login methods are enabled for this account.');
        return;
      }
      setMethods(enabled);
      const primary = enabled.find((m) => m.is_primary) || enabled[0];
      setSelectedMethod(primary.method);
      setPhase('method');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not load login methods');
    } finally {
      setLoading(false);
    }
  };

  const handleSendOtp = async () => {
    setError('');
    setLoading(true);
    try {
      const result = await sendPhoneOtp(email);
      setOtpSent(true);
      setSuccess(result.message);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to send OTP');
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    const methodInfo = visibleMethods.find((m) => m.method === selectedMethod);
    if (!methodInfo) {
      setError('Please select a valid login method.');
      return;
    }

    setLoading(true);
    try {
      await signInWithMethod({
        email,
        method: selectedMethod,
        password: selectedMethod !== 'phone_otp' ? password : undefined,
        totp_code:
          selectedMethod === 'email_password_totp' ? totpCode : undefined,
        phone_otp: selectedMethod === 'phone_otp' ? phoneOtp : undefined,
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to sign in');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-4">
      <Card className="w-full max-w-md p-6 space-y-6">
        <div className="space-y-2 text-center">
          <h1 className="text-2xl font-bold">Welcome Back</h1>
          <p className="text-muted-foreground">Sign in to your lms.al-qudwah account</p>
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

        {phase === 'email' && (
          <form onSubmit={handleLoadMethods} className="space-y-4" noValidate>
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                data-testid="login-email-input"
              />
            </div>
            <Button type="submit" className="w-full bg-blue-600 hover:bg-blue-700" disabled={loading} data-testid="login-continue-button">
              {loading ? 'Loading...' : 'Continue'}
            </Button>
            <div className="text-center text-sm">
              <Link href="/auth/forgot-password" className="text-blue-600 hover:text-blue-700 font-medium">
                Forgot password?
              </Link>
            </div>
          </form>
        )}

        {phase === 'method' && (
          <form onSubmit={handleLogin} className="space-y-4" noValidate>
            <p className="text-sm text-muted-foreground">Signing in as {email}</p>

            {visibleMethods.length > 1 && (
              <div className="space-y-2">
                <Label>Login method</Label>
                <RadioGroup
                  value={selectedMethod}
                  onValueChange={(v) => {
                    setSelectedMethod(v as LoginMethod);
                    setError('');
                  }}
                >
                  {visibleMethods.map((method) => (
                    <div key={method.method} className="flex items-center gap-2">
                      <RadioGroupItem
                        value={method.method}
                        id={`login-${method.method}`}
                      />
                      <Label htmlFor={`login-${method.method}`}>
                        {method.label}
                        {method.is_primary ? ' (primary)' : ''}
                      </Label>
                    </div>
                  ))}
                </RadioGroup>
              </div>
            )}

            {visibleMethods.length === 1 && (
              <p className="text-sm text-muted-foreground">
                Signing in with {visibleMethods[0].label}
              </p>
            )}

            {selectedMethod === 'passkey' && (
              <Alert>
                <AlertDescription>
                  Passkey login is coming soon. Please choose another method.
                </AlertDescription>
              </Alert>
            )}

            {selectedMethod !== 'phone_otp' && selectedMethod !== 'passkey' && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password">Password</Label>
                  <Link
                    href="/auth/forgot-password"
                    className="text-xs text-blue-600 hover:text-blue-700 font-medium"
                  >
                    Forgot password?
                  </Link>
                </div>
                <Input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  data-testid="login-password-input"
                />
              </div>
            )}

            {selectedMethod === 'email_password_totp' && (
              <div className="space-y-2">
                <Label htmlFor="totp">Authenticator code</Label>
                <Input
                  id="totp"
                  placeholder="123456"
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  required
                />
              </div>
            )}

            {selectedMethod === 'phone_otp' && (
              <div className="space-y-3">
                <Button type="button" variant="outline" className="w-full" onClick={handleSendOtp} disabled={loading}>
                  {otpSent ? 'Resend OTP' : 'Send OTP to phone'}
                </Button>
                <div className="space-y-2">
                  <Label htmlFor="phoneOtp">Phone OTP</Label>
                  <Input
                    id="phoneOtp"
                    placeholder="123456"
                    value={phoneOtp}
                    onChange={(e) => setPhoneOtp(e.target.value)}
                    required
                  />
                </div>
              </div>
            )}

            <div className="flex gap-3">
              <Button
                type="button"
                variant="outline"
                className="flex-1"
                onClick={() => {
                  setPhase('email');
                  setMethods([]);
                }}
              >
                Back
              </Button>
              <Button
                type="submit"
                className="flex-1 bg-blue-600 hover:bg-blue-700"
                disabled={loading || selectedMethod === 'passkey'}
                data-testid="login-submit-button"
              >
                {loading ? 'Signing in...' : 'Sign In'}
              </Button>
            </div>
          </form>
        )}

        <div className="text-center text-sm">
          <span className="text-muted-foreground">Don&apos;t have an account? </span>
          <Link href="/auth/signup" className="text-blue-600 hover:text-blue-700 font-medium">
            Sign Up
          </Link>
        </div>
      </Card>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center">Loading...</div>}>
      <LoginForm />
    </Suspense>
  );
}
