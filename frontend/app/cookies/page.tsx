import type { Metadata } from 'next';
import { LegalDocumentView } from '@/components/lms/legal-document-view';
import { cookiePolicySections } from '@/lib/legal-content';

export const metadata: Metadata = {
  title: 'Cookie Policy | Al-Qudwah',
  description: 'Cookie categories used by Al-Qudwah and how to manage your preferences.',
};

export default function CookiePolicyPage() {
  return (
    <LegalDocumentView
      title="Cookie Policy"
      subtitle="Details about the cookies and local storage we use, grouped by purpose. You can accept only essential cookies or choose optional categories."
      sections={cookiePolicySections}
      showCookieLink
    />
  );
}
