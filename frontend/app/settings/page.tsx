'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { updateUserSettings } from '@/lib/api-client';
import { useResolvedProfileAvatar } from '@/hooks/use-resolved-profile-avatar';
import { StudentShell } from '@/components/lms/student-shell';
import { PageHeader } from '@/components/lms/page-header';
import { MaterialIcon } from '@/components/lms/material-icon';
import { ProfilePictureUpload } from '@/components/lms/profile-picture-upload';
import { PhoneInput } from '@/components/phone-input';
import { isValidPhoneNumber } from '@/lib/phone-utils';
import { cn } from '@/lib/utils';

const TABS = ['Profile', 'Account & Security', 'Notifications'] as const;

export default function SettingsPage() {
  const router = useRouter();
  const { user, loading, isAuthenticated, refreshUser } = useAuth();
  const { profilePictureSvg, profilePictureUrl } = useResolvedProfileAvatar(user);
  const [activeTab, setActiveTab] = useState<(typeof TABS)[number]>('Profile');
  const [fullName, setFullName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [savedName, setSavedName] = useState('');
  const [savedPhone, setSavedPhone] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!loading && !isAuthenticated) router.replace('/auth/login');
  }, [loading, isAuthenticated, router]);

  useEffect(() => {
    if (!user) return;
    const name = user.full_name || '';
    const phone = user.phone_number || '';
    setFullName(name);
    setPhoneNumber(phone);
    setSavedName(name);
    setSavedPhone(phone);
  }, [user]);

  const isDirty = useMemo(
    () => fullName !== savedName || phoneNumber !== savedPhone,
    [fullName, phoneNumber, savedName, savedPhone]
  );

  const handlePhotoChange = async (svg: string | null) => {
    setError('');
    setSuccess('');
    setSaving(true);
    try {
      await updateUserSettings({ profile_picture_svg: svg });
      await refreshUser();
      setSuccess(svg ? 'Profile photo updated' : 'Profile photo removed');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update profile photo');
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async () => {
    if (!isDirty || saving) return;
    setError('');
    setSuccess('');
    if (phoneNumber && !isValidPhoneNumber(phoneNumber)) {
      setError('Enter a valid phone number with country code');
      return;
    }
    setSaving(true);
    try {
      await updateUserSettings({ full_name: fullName, phone_number: phoneNumber });
      await refreshUser();
      setSavedName(fullName);
      setSavedPhone(phoneNumber);
      setSuccess('Settings saved successfully');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  if (loading || !user) {
    return (
      <StudentShell activeNav="/settings">
        <p className="text-on-surface-variant">Loading…</p>
      </StudentShell>
    );
  }

  return (
    <StudentShell activeNav="/settings">
      <PageHeader
        title="Settings"
        description="Manage your scholar profile and preferences."
      />

      <nav className="flex gap-4 border-b border-outline-variant overflow-x-auto no-scrollbar pb-2 mb-stack-lg">
        {TABS.map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setActiveTab(tab)}
            className={cn(
              'font-text-sm text-text-sm pb-2 whitespace-nowrap transition-colors',
              activeTab === tab
                ? 'font-semibold text-primary border-b-2 border-primary'
                : 'font-medium text-on-surface-variant hover:text-on-surface'
            )}
          >
            {tab}
          </button>
        ))}
      </nav>

      {error && (
        <p className="text-destructive font-text-sm mb-4" role="alert">
          {error}
        </p>
      )}
      {success && (
        <p className="text-primary font-text-sm mb-4" role="status">
          {success}
        </p>
      )}

      {activeTab === 'Profile' ? (
        <section className="flex flex-col gap-stack-lg max-w-xl">
          <div className="rounded-lg border border-outline-variant bg-surface-container-low p-padding-card">
            <ProfilePictureUpload
              name={fullName || user.full_name}
              email={user.email}
              profilePictureSvg={profilePictureSvg}
              profilePictureUrl={profilePictureUrl}
              onChange={handlePhotoChange}
            />
          </div>

          <form
            className="flex flex-col gap-stack-md bg-surface-container-low p-padding-card rounded-lg border border-outline-variant"
            onSubmit={(e) => {
              e.preventDefault();
              void handleSave();
            }}
          >
            <div className="flex flex-col gap-2">
              <label className="font-text-sm text-text-sm font-medium text-on-surface" htmlFor="fullName">
                Full Name
              </label>
              <div className="relative">
                <MaterialIcon
                  name="person"
                  size={20}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant"
                />
                <input
                  id="fullName"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full bg-surface border border-outline-variant rounded-md py-3 pl-10 pr-4 text-on-surface focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary font-text-base text-text-base"
                />
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <label
                className="font-text-sm text-text-sm font-medium text-on-surface-variant"
                htmlFor="email"
              >
                Email Address (Read-only)
              </label>
              <div className="relative opacity-60 cursor-not-allowed">
                <MaterialIcon
                  name="mail"
                  size={20}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant"
                />
                <input
                  id="email"
                  type="email"
                  value={user.email}
                  disabled
                  readOnly
                  className="w-full bg-surface-container border border-outline-variant rounded-md py-3 pl-10 pr-4 text-on-surface font-text-base cursor-not-allowed"
                />
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <label className="font-text-sm text-text-sm font-medium text-on-surface" htmlFor="phone">
                Phone Number
              </label>
              <PhoneInput id="phone" value={phoneNumber} onChange={setPhoneNumber} />
            </div>

            <div className="pt-stack-sm">
              <button
                type="submit"
                disabled={!isDirty || saving}
                className="w-full bg-primary text-on-primary-fixed font-text-sm text-text-sm font-semibold py-3 px-6 rounded-md hover:bg-primary-container hover:text-on-primary-container transition-colors shadow-[0_0_15px_rgba(126,217,158,0.2)] disabled:opacity-50"
              >
                {saving ? 'Saving…' : 'Save Changes'}
              </button>
            </div>
          </form>
        </section>
      ) : (
        <p className="font-text-sm text-on-surface-variant">
          {activeTab} settings coming soon.
        </p>
      )}
    </StudentShell>
  );
}
