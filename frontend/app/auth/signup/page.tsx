'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { setupTotp, LoginMethod } from '@/lib/api-client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Checkbox } from '@/components/ui/checkbox';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { PhoneInput } from '@/components/phone-input';
import { formatPhoneDisplay, isValidPhoneNumber } from '@/lib/phone-utils';

const RequiredMark = () => <span className="text-destructive ml-0.5">*</span>;

const METHOD_LABELS: Record<LoginMethod, string> = {
  email_password: 'Email & Password',
  email_password_totp: 'Email, Password & Authenticator',
  phone_otp: 'Phone Number OTP',
  passkey: 'Passkey (Coming Soon)',
};

export default function SignUpPage() {
  const router = useRouter();
  const { signUpComplete } = useAuth();

  const [step, setStep] = useState(1);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [mfaTotpEnabled, setMfaTotpEnabled] = useState(false);
  const [mfaPhoneEnabled, setMfaPhoneEnabled] = useState(false);
  const [primaryMethod, setPrimaryMethod] = useState<LoginMethod>('email_password');
  const [totpSecret, setTotpSecret] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [qrCodeUrl, setQrCodeUrl] = useState('');

  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const availableMethods: LoginMethod[] = ['email_password'];
  if (mfaTotpEnabled) availableMethods.push('email_password_totp');
  if (mfaPhoneEnabled) availableMethods.push('phone_otp');

  const handleStep1Next = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters');
      return;
    }
    if (!fullName.trim()) {
      setError('Full name is required');
      return;
    }
    if (!email.trim()) {
      setError('Email is required');
      return;
    }
    if (phoneNumber && !isValidPhoneNumber(phoneNumber)) {
      setError('Enter a valid phone number or leave it blank');
      return;
    }

    if (!isValidPhoneNumber(phoneNumber)) {
      setMfaPhoneEnabled(false);
      if (primaryMethod === 'phone_otp') {
        setPrimaryMethod('email_password');
      }
    }

    setStep(2);
  };

  const handleEnableTotp = async (checked: boolean) => {
    setMfaTotpEnabled(checked);
    if (checked) {
      try {
        const setup = await setupTotp(email);
        setTotpSecret(setup.secret);
        setQrCodeUrl(setup.qr_code_data_url || '');
        if (primaryMethod === 'email_password') {
          setPrimaryMethod('email_password_totp');
        }
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Failed to setup authenticator');
        setMfaTotpEnabled(false);
      }
    } else {
      setTotpSecret('');
      setTotpCode('');
      setQrCodeUrl('');
      if (primaryMethod === 'email_password_totp') {
        setPrimaryMethod('email_password');
      }
    }
  };

  const handleEnablePhone = (checked: boolean) => {
    if (checked && !isValidPhoneNumber(phoneNumber)) {
      setError('Add a valid phone number in step 1 to use Phone OTP');
      return;
    }
    setError('');
    setMfaPhoneEnabled(checked);
    if (checked && primaryMethod === 'email_password') {
      setPrimaryMethod('phone_otp');
    }
    if (!checked && primaryMethod === 'phone_otp') {
      setPrimaryMethod('email_password');
    }
  };

  const handleComplete = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (mfaTotpEnabled && !totpCode.trim()) {
      setError('Enter the 6-digit code from your authenticator app');
      return;
    }

    if (!availableMethods.includes(primaryMethod)) {
      setError('Choose a primary login method that matches your enabled options');
      return;
    }

    if (mfaPhoneEnabled && !isValidPhoneNumber(phoneNumber)) {
      setError('A valid phone number is required for Phone OTP');
      return;
    }

    setLoading(true);
    try {
      await signUpComplete({
        full_name: fullName.trim(),
        email: email.trim(),
        phone_number: phoneNumber || undefined,
        password,
        mfa_totp_enabled: mfaTotpEnabled,
        mfa_phone_otp_enabled: mfaPhoneEnabled,
        totp_code: mfaTotpEnabled ? totpCode : undefined,
        totp_secret: mfaTotpEnabled ? totpSecret : undefined,
        primary_login_method: primaryMethod,
      });
      router.push('/auth/login?registered=1');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to sign up');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-4 py-8">
      <Card className="w-full max-w-lg p-6 space-y-6">
        <div className="space-y-2 text-center">
          <h1 className="text-2xl font-bold">Create Account</h1>
          <p className="text-muted-foreground">
            Step {step} of 2 — {step === 1 ? 'Basic details' : 'Security & login methods'}
          </p>
        </div>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {step === 1 && (
          <form onSubmit={handleStep1Next} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="fullName">
                Full Name
                <RequiredMark />
              </Label>
              <Input
                id="fullName"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">
                Email
                <RequiredMark />
              </Label>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="phone">
                Phone Number
                <span className="text-muted-foreground font-normal ml-1">(optional)</span>
              </Label>
              <PhoneInput
                id="phone"
                value={phoneNumber}
                onChange={setPhoneNumber}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">
                Password
                <RequiredMark />
              </Label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirmPassword">
                Confirm Password
                <RequiredMark />
              </Label>
              <Input
                id="confirmPassword"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
              />
            </div>
            <Button type="submit" className="w-full bg-blue-600 hover:bg-blue-700">
              Continue
            </Button>
          </form>
        )}

        {step === 2 && (
          <form onSubmit={handleComplete} className="space-y-6">
            <div className="space-y-4 rounded-lg border p-4">
              <h2 className="font-semibold">Multi-factor authentication</h2>
              <div className="flex items-start gap-3">
                <Checkbox
                  id="totp"
                  checked={mfaTotpEnabled}
                  onCheckedChange={(v) => handleEnableTotp(v === true)}
                />
                <div className="space-y-1">
                  <Label htmlFor="totp">Google Authenticator (TOTP)</Label>
                  <p className="text-sm text-muted-foreground">
                    Scan a QR code with Google Authenticator or similar apps.
                  </p>
                </div>
              </div>
              {mfaTotpEnabled && qrCodeUrl && (
                <div className="space-y-3 pl-7">
                  <img src={qrCodeUrl} alt="Authenticator QR code" className="w-40 h-40 border rounded" />
                  <div className="space-y-2">
                    <Label htmlFor="totpCode">Verification code</Label>
                    <Input
                      id="totpCode"
                      placeholder="123456"
                      value={totpCode}
                      onChange={(e) => setTotpCode(e.target.value)}
                    />
                  </div>
                </div>
              )}
              <div className="flex items-start gap-3">
                <Checkbox
                  id="phoneOtp"
                  checked={mfaPhoneEnabled}
                  disabled={!isValidPhoneNumber(phoneNumber)}
                  onCheckedChange={(v) => handleEnablePhone(v === true)}
                />
                <div className="space-y-1">
                  <Label htmlFor="phoneOtp">Phone OTP (Twilio)</Label>
                  <p className="text-sm text-muted-foreground">
                    {isValidPhoneNumber(phoneNumber)
                      ? `Receive one-time codes via SMS to ${formatPhoneDisplay(phoneNumber)}.`
                      : 'Add a phone number in step 1 to enable SMS verification.'}
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-3 rounded-lg border p-4">
              <h2 className="font-semibold">Primary login method</h2>
              <p className="text-sm text-muted-foreground">
                Only methods you enable above are available at sign-in.
              </p>
              <RadioGroup
                value={primaryMethod}
                onValueChange={(v) => setPrimaryMethod(v as LoginMethod)}
              >
                {availableMethods.map((method) => (
                  <div key={method} className="flex items-center gap-2">
                    <RadioGroupItem value={method} id={method} />
                    <Label htmlFor={method}>{METHOD_LABELS[method]}</Label>
                  </div>
                ))}
              </RadioGroup>
            </div>

            <div className="flex gap-3">
              <Button type="button" variant="outline" className="flex-1" onClick={() => setStep(1)}>
                Back
              </Button>
              <Button
                type="submit"
                className="flex-1 bg-blue-600 hover:bg-blue-700"
                disabled={loading}
              >
                {loading ? 'Creating account...' : 'Complete Sign Up'}
              </Button>
            </div>
          </form>
        )}

        <div className="text-center text-sm">
          <span className="text-muted-foreground">Already have an account? </span>
          <Link href="/auth/login" className="text-blue-600 hover:text-blue-700 font-medium">
            Sign In
          </Link>
        </div>
      </Card>
    </div>
  );
}
