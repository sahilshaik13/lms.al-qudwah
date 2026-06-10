import type { Metadata } from 'next';
import { LegalDocumentView } from '@/components/lms/legal-document-view';
import { termsSections } from '@/lib/legal-content';

export const metadata: Metadata = {
  title: 'Terms & Conditions | Al-Qudwah',
  description: 'Terms governing your use of the Al-Qudwah learning platform.',
};

export default function TermsPage() {
  return (
    <LegalDocumentView
      title="Terms & Conditions"
      subtitle="Please read these Terms carefully before creating an account, enrolling in courses, or using any part of the Al-Qudwah platform."
      sections={termsSections}
    />
  );
}
