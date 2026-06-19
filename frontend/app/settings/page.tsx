'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { updateUserSettings, listDeviceSessions, revokeDeviceSession, type DeviceSession } from '@/lib/api-client';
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
  const [devices, setDevices] = useState<DeviceSession[]>([]);
  const [devicesLoading, setDevicesLoading] = useState(false);
  const [devicesError, setDevicesError] = useState('');
  const [revokingId, setRevokingId] = useState<string | null>(null);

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

  useEffect(() => {
    if (activeTab !== 'Account & Security' || !isAuthenticated) return;
    setDevicesLoading(true);
    setDevicesError('');
    void listDeviceSessions()
      .then(setDevices)
      .catch((err: unknown) => {
        setDevicesError(err instanceof Error ? err.message : 'Failed to load devices');
      })
      .finally(() => setDevicesLoading(false));
  }, [activeTab, isAuthenticated]);

  const handleRevokeDevice = async (sessionId: string) => {
    setRevokingId(sessionId);
    setDevicesError('');
    try {
      await revokeDeviceSession(sessionId);
      setDevices((prev) => prev.filter((device) => device.id !== sessionId));
      setSuccess('Device signed out');
    } catch (err: unknown) {
      setDevicesError(err instanceof Error ? err.message : 'Failed to sign out device');
    } finally {
      setRevokingId(null);
    }
  };

  const formatLastSeen = (value: string) => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return date.toLocaleString();
  };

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
      ) : activeTab === 'Account & Security' ? (
        <section className="surface-container rounded-xl border border-outline-variant p-padding-card max-w-2xl">
          <h3 className="font-text-xl text-text-xl text-on-surface mb-2">Signed-in devices</h3>
          <p className="font-text-sm text-text-sm text-on-surface-variant mb-stack-md">
            You can stay signed in on multiple devices. Course video plays on one device at a time.
            Sign out devices you no longer use.
          </p>

          {devicesError && (
            <p className="mb-4 font-text-sm text-text-sm text-destructive border border-destructive/30 bg-destructive/10 rounded-lg px-4 py-3">
              {devicesError}
            </p>
          )}

          {devicesLoading ? (
            <p className="font-text-sm text-on-surface-variant">Loading devices…</p>
          ) : devices.length === 0 ? (
            <p className="font-text-sm text-on-surface-variant">No active devices found.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {devices.map((device) => (
                <li
                  key={device.id}
                  className="flex items-center justify-between gap-4 rounded-lg border border-outline-variant bg-surface-container-low px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="font-text-sm text-text-sm font-semibold text-on-surface truncate">
                      {device.device_label}
                      {device.is_current ? (
                        <span className="ml-2 text-primary font-medium">(This device)</span>
                      ) : null}
                    </p>
                    <p className="font-text-xs text-text-xs text-on-surface-variant mt-1">
                      Last active {formatLastSeen(device.last_seen_at)}
                      {device.ip_address ? ` · ${device.ip_address}` : ''}
                    </p>
                  </div>
                  {!device.is_current ? (
                    <button
                      type="button"
                      disabled={revokingId === device.id}
                      onClick={() => void handleRevokeDevice(device.id)}
                      className="shrink-0 rounded-md border border-outline-variant px-3 py-1.5 font-text-xs text-text-xs text-on-surface-variant hover:border-destructive hover:text-destructive transition-colors disabled:opacity-50"
                    >
                      {revokingId === device.id ? 'Signing out…' : 'Sign out'}
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : (
        <p className="font-text-sm text-on-surface-variant">
          {activeTab} settings coming soon.
        </p>
      )}
    </StudentShell>
  );
}
