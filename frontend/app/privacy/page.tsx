import type { Metadata } from 'next';
import { LegalDocumentView } from '@/components/lms/legal-document-view';
import { privacySections } from '@/lib/legal-content';

export const metadata: Metadata = {
  title: 'Privacy Policy | Al-Qudwah',
  description: 'How Al-Qudwah collects, uses, and protects your personal information.',
};

export default function PrivacyPolicyPage() {
  return (
    <LegalDocumentView
      title="Privacy Policy"
      subtitle="This policy describes the personal information we collect through the Al-Qudwah learning platform, why we collect it, who we share it with, and the choices available to you."
      sections={privacySections}
      showCookieLink
    />
  );
}
