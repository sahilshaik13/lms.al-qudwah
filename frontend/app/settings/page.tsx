'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { setupTotp, updateUserSettings, LoginMethod } from '@/lib/api-client';
import { Header } from '@/components/header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Checkbox } from '@/components/ui/checkbox';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { PhoneInput } from '@/components/phone-input';
import { isValidPhoneNumber } from '@/lib/phone-utils';

const METHOD_LABELS: Record<LoginMethod, string> = {
  email_password: 'Email & Password',
  email_password_totp: 'Email, Password & Authenticator',
  phone_otp: 'Phone Number OTP',
  passkey: 'Passkey (Coming Soon)',
};

interface SettingsSnapshot {
  fullName: string;
  phoneNumber: string;
  mfaTotpEnabled: boolean;
  mfaPhoneEnabled: boolean;
  primaryMethod: LoginMethod;
}

function snapshotFromUser(user: NonNullable<ReturnType<typeof useAuth>['user']>): SettingsSnapshot {
  return {
    fullName: user.full_name || '',
    phoneNumber: user.phone_number || '',
    mfaTotpEnabled: !!user.mfa_totp_enabled,
    mfaPhoneEnabled: !!user.mfa_phone_otp_enabled,
    primaryMethod: (user.primary_login_method as LoginMethod) || 'email_password',
  };
}

export default function SettingsPage() {
  const router = useRouter();
  const { user, loading, isAuthenticated, refreshUser } = useAuth();

  const [saved, setSaved] = useState<SettingsSnapshot | null>(null);
  const [fullName, setFullName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [mfaTotpEnabled, setMfaTotpEnabled] = useState(false);
  const [mfaPhoneEnabled, setMfaPhoneEnabled] = useState(false);
  const [primaryMethod, setPrimaryMethod] = useState<LoginMethod>('email_password');
  const [totpSecret, setTotpSecret] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [qrCodeUrl, setQrCodeUrl] = useState('');

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!loading && !isAuthenticated) {
      router.replace('/auth/login');
    }
  }, [loading, isAuthenticated, router]);

  useEffect(() => {
    if (!user) return;
    const snapshot = snapshotFromUser(user);
    setSaved(snapshot);
    setFullName(snapshot.fullName);
    setPhoneNumber(snapshot.phoneNumber);
    setMfaTotpEnabled(snapshot.mfaTotpEnabled);
    setMfaPhoneEnabled(snapshot.mfaPhoneEnabled);
    setPrimaryMethod(snapshot.primaryMethod);
    setTotpSecret('');
    setTotpCode('');
    setQrCodeUrl('');
  }, [user]);

  const availableMethods: LoginMethod[] = ['email_password'];
  if (mfaTotpEnabled) availableMethods.push('email_password_totp');
  if (mfaPhoneEnabled) availableMethods.push('phone_otp');

  const isDirty = useMemo(() => {
    if (!saved) return false;
    return (
      fullName !== saved.fullName ||
      phoneNumber !== saved.phoneNumber ||
      mfaTotpEnabled !== saved.mfaTotpEnabled ||
      mfaPhoneEnabled !== saved.mfaPhoneEnabled ||
      primaryMethod !== saved.primaryMethod
    );
  }, [saved, fullName, phoneNumber, mfaTotpEnabled, mfaPhoneEnabled, primaryMethod]);

  const handleTotpToggle = async (checked: boolean) => {
    if (checked && user) {
      const setup = await setupTotp(user.email);
      setTotpSecret(setup.secret);
      setQrCodeUrl(setup.qr_code_data_url || '');
    } else {
      setTotpSecret('');
      setTotpCode('');
      setQrCodeUrl('');
    }
    setMfaTotpEnabled(checked);
  };

  const handlePhoneNumberChange = (value: string) => {
    setPhoneNumber(value);
    if (mfaPhoneEnabled && !isValidPhoneNumber(value)) {
      setMfaPhoneEnabled(false);
      if (primaryMethod === 'phone_otp') {
        setPrimaryMethod('email_password');
      }
    }
  };

  const handlePhoneToggle = (checked: boolean) => {
    if (checked && !isValidPhoneNumber(phoneNumber)) {
      setError('Enter a valid phone number before enabling Phone OTP');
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

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isDirty || saving) return;

    setError('');
    setSuccess('');

    if (mfaTotpEnabled && totpSecret && !totpCode.trim()) {
      setError('Enter the authenticator code to confirm TOTP setup');
      return;
    }

    if (!availableMethods.includes(primaryMethod)) {
      setError('Primary login method must match your enabled options');
      return;
    }

    if (phoneNumber && !isValidPhoneNumber(phoneNumber)) {
      setError('Enter a valid phone number with country code');
      return;
    }

    if (mfaPhoneEnabled && !isValidPhoneNumber(phoneNumber)) {
      setError('A valid phone number is required for Phone OTP');
      return;
    }

    setSaving(true);
    try {
      await updateUserSettings(
        {
          full_name: fullName,
          phone_number: phoneNumber,
          mfa_totp_enabled: mfaTotpEnabled,
          mfa_phone_otp_enabled: mfaPhoneEnabled,
          primary_login_method: primaryMethod,
          login_email_password_enabled: true,
          login_email_password_totp_enabled: mfaTotpEnabled,
          login_phone_otp_enabled: mfaPhoneEnabled,
        },
        mfaTotpEnabled ? totpSecret : undefined,
        mfaTotpEnabled ? totpCode : undefined
      );
      await refreshUser();
      setSuccess('Settings saved successfully');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  if (loading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-muted-foreground">Loading...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container mx-auto max-w-2xl px-4 py-8">
        <Card className="p-6 space-y-6">
          <div>
            <h1 className="text-2xl font-bold">Account Settings</h1>
            <p className="text-muted-foreground">Update your profile and login preferences</p>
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

          <form onSubmit={handleSave} className="space-y-6">
            <div className="space-y-4">
              <h2 className="font-semibold">Profile</h2>
              <div className="space-y-2">
                <Label htmlFor="fullName">Full Name</Label>
                <Input id="fullName" value={fullName} onChange={(e) => setFullName(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input id="email" value={user.email} disabled />
              </div>
              <div className="space-y-2">
                <Label htmlFor="phone">Phone Number</Label>
                <PhoneInput
                  id="phone"
                  value={phoneNumber}
                  onChange={handlePhoneNumberChange}
                />
              </div>
            </div>

            <div className="space-y-4 rounded-lg border p-4">
              <h2 className="font-semibold">Multi-factor authentication</h2>
              <div className="flex items-start gap-3">
                <Checkbox
                  id="settings-totp"
                  checked={mfaTotpEnabled}
                  onCheckedChange={(v) => handleTotpToggle(v === true)}
                />
                <Label htmlFor="settings-totp">Google Authenticator</Label>
              </div>
              {mfaTotpEnabled && qrCodeUrl && (
                <div className="pl-7 space-y-3">
                  <img src={qrCodeUrl} alt="Authenticator QR" className="w-36 h-36 border rounded" />
                  <Input
                    placeholder="6-digit code"
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                  />
                </div>
              )}
              <div className="flex items-start gap-3">
                <Checkbox
                  id="settings-phone"
                  checked={mfaPhoneEnabled}
                  onCheckedChange={(v) => handlePhoneToggle(v === true)}
                />
                <div className="space-y-1">
                  <Label htmlFor="settings-phone">Phone OTP (Twilio SMS)</Label>
                  <p className="text-xs text-muted-foreground">
                    Requires a valid phone number above.
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-3 rounded-lg border p-4">
              <h2 className="font-semibold">Primary login method</h2>
              <RadioGroup value={primaryMethod} onValueChange={(v) => setPrimaryMethod(v as LoginMethod)}>
                {availableMethods.map((method) => (
                  <div key={method} className="flex items-center gap-2">
                    <RadioGroupItem value={method} id={`settings-${method}`} />
                    <Label htmlFor={`settings-${method}`}>{METHOD_LABELS[method]}</Label>
                  </div>
                ))}
              </RadioGroup>
            </div>

            <Button
              type="submit"
              className="bg-blue-600 hover:bg-blue-700"
              disabled={!isDirty || saving}
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </Button>
          </form>
        </Card>
      </main>
    </div>
  );
}
