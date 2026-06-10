'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { useAuth } from '@/lib/auth-context';
import { updateUserSettings } from '@/lib/api-client';
import { StudentShell } from '@/components/lms/student-shell';
import { MaterialIcon } from '@/components/lms/material-icon';
import { PhoneInput } from '@/components/phone-input';
import { STITCH_IMAGES } from '@/lib/stitch-assets';
import { isValidPhoneNumber } from '@/lib/phone-utils';
import { cn } from '@/lib/utils';

const TABS = ['Profile', 'Account & Security', 'Notifications'] as const;

export default function SettingsPage() {
  const router = useRouter();
  const { user, loading, isAuthenticated, refreshUser } = useAuth();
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
      {/* student_settings_bilingual_premium/code.html */}
      <section className="flex flex-col gap-stack-sm mb-stack-lg">
        <h2 className="font-text-3xl text-text-3xl text-on-surface font-bold">Settings</h2>
        <p className="font-text-sm text-text-sm text-on-surface-variant">
          Manage your scholar profile and preferences.
        </p>
      </section>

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
          <div className="flex flex-col items-center gap-stack-md bg-surface-container-low p-padding-card rounded-lg border border-outline-variant">
            <div className="relative w-24 h-24 rounded-full border-2 border-primary overflow-hidden">
              <Image
                src={STITCH_IMAGES.settingsAvatar}
                alt="Profile"
                fill
                className="object-cover"
                sizes="96px"
              />
              <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity cursor-pointer">
                <MaterialIcon name="photo_camera" size={28} className="text-white" />
              </div>
            </div>
            <div className="text-center">
              <button
                type="button"
                className="font-text-sm text-text-sm font-semibold text-primary hover:text-primary-container transition-colors"
              >
                Change Photo
              </button>
              <p className="font-text-xs text-text-xs text-on-surface-variant mt-1">
                JPG, GIF or PNG. Max size of 800K
              </p>
            </div>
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
