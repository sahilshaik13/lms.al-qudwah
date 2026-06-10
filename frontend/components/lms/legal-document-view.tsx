import Link from 'next/link';
import { BrandLogo } from '@/components/lms/brand-logo';
import { MaterialIcon } from '@/components/lms/material-icon';
import type { LegalSection } from '@/lib/legal-content';
import { LEGAL_CONTACT_EMAIL, LEGAL_LAST_UPDATED } from '@/lib/legal-content';

interface LegalDocumentViewProps {
  title: string;
  subtitle: string;
  sections: LegalSection[];
  showCookieLink?: boolean;
}

export function LegalDocumentView({
  title,
  subtitle,
  sections,
  showCookieLink = false,
}: LegalDocumentViewProps) {
  return (
    <div className="min-h-screen bg-background text-on-surface">
      <header className="border-b border-surface-variant bg-surface-container-low/40">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-4 py-6 md:px-8">
          <BrandLogo href="/" />
          <Link
            href="/courses"
            className="inline-flex items-center gap-1 text-sm text-on-surface-variant hover:text-primary"
          >
            <MaterialIcon name="arrow_back" size={18} />
            Back to courses
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-10 md:px-8 md:py-14">
        <p className="text-xs font-semibold uppercase tracking-widest text-primary">
          Last updated: {LEGAL_LAST_UPDATED}
        </p>
        <h1 className="mt-2 font-display text-4xl font-bold text-on-surface">{title}</h1>
        <p className="mt-3 max-w-3xl text-on-surface-variant">{subtitle}</p>

        {showCookieLink ? (
          <p className="mt-4 text-sm text-on-surface-variant">
            Manage optional cookies anytime via{' '}
            <button
              type="button"
              className="font-semibold text-primary underline"
              data-open-cookie-preferences
            >
              Cookie preferences
            </button>
            .
          </p>
        ) : null}

        <nav className="mt-8 rounded-xl border border-surface-variant bg-surface-container-low p-4">
          <p className="mb-2 text-sm font-semibold text-on-surface">On this page</p>
          <ul className="grid gap-1 sm:grid-cols-2">
            {sections.map((section) => (
              <li key={section.id}>
                <a
                  href={`#${section.id}`}
                  className="text-sm text-on-surface-variant hover:text-primary"
                >
                  {section.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <article className="prose prose-invert mt-10 max-w-none space-y-10">
          {sections.map((section) => (
            <section key={section.id} id={section.id} className="scroll-mt-24">
              <h2 className="font-display text-2xl font-semibold text-on-surface">{section.title}</h2>
              <div className="mt-4 space-y-4 text-sm leading-relaxed text-on-surface-variant">
                {section.paragraphs.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
                {section.bullets ? (
                  <ul className="list-disc space-y-2 pl-5">
                    {section.bullets.map((bullet) => (
                      <li key={bullet}>{bullet}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </section>
          ))}
        </article>

        <footer className="mt-14 border-t border-surface-variant pt-8 text-sm text-on-surface-variant">
          <p>
            Questions? Contact{' '}
            <a href={`mailto:${LEGAL_CONTACT_EMAIL}`} className="text-primary hover:underline">
              {LEGAL_CONTACT_EMAIL}
            </a>
          </p>
          <div className="mt-4 flex flex-wrap gap-4">
            <Link href="/privacy" className="hover:text-primary">
              Privacy Policy
            </Link>
            <Link href="/terms" className="hover:text-primary">
              Terms & Conditions
            </Link>
            <Link href="/cookies" className="hover:text-primary">
              Cookie Policy
            </Link>
          </div>
        </footer>
      </main>
    </div>
  );
}
