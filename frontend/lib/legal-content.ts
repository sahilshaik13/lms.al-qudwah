export interface LegalSection {
  id: string;
  title: string;
  paragraphs: string[];
  bullets?: string[];
}

export const LEGAL_LAST_UPDATED = '27 June 2026';
export const LEGAL_CONTACT_EMAIL = 'privacy@al-qudwah.com';

export const privacySections: LegalSection[] = [
  {
    id: 'introduction',
    title: '1. Introduction',
    paragraphs: [
      'Al-Qudwah (\u201cwe\u201d, \u201cus\u201d, \u201cour\u201d) operates the lms.al-qudwah learning platform at lms.al-qudwah.vercel.app and related services (the \u201cPlatform\u201d). This Privacy Policy explains how we collect, use, store, and share personal information when you create an account, enroll in courses, watch lessons, make purchases, or otherwise use the Platform.',
      'By using the Platform, you acknowledge this Policy. If you do not agree, please do not use the Platform.',
    ],
  },
  {
    id: 'controller',
    title: '2. Data controller',
    paragraphs: [
      'Al-Qudwah is the data controller for personal information processed through the Platform. For privacy requests, contact us at privacy@al-qudwah.com.',
    ],
  },
  {
    id: 'data-we-collect',
    title: '3. Information we collect',
    paragraphs: ['We collect the following categories of information:'],
    bullets: [
      'Account & identity: full name, email address, phone number (optional), role (student or admin), account creation date, and authentication credentials stored by our identity provider (passwords are not stored in our application database).',
      'Profile & security: multi-factor authentication settings, TOTP secrets when enabled, login method preferences, and temporary phone OTP codes when SMS verification is used.',
      'Learning activity: course enrollments, lesson completion, progress percentage, last watched lesson, video resume position, watch duration, video heartbeats and skip/drop events, quiz attempts and scores, lesson notes, course reviews, certificates issued, and daily learning aggregates (minutes watched, streaks, heatmaps).',
      'Payments: course prices paid, currency, payment status, Stripe payment intent identifiers, and coupon codes used. We do not store full payment card numbers; card data is processed by Stripe.',
      'Communications: in-app notifications and transactional emails (enrollment confirmations, announcements, certificates) sent to your email address.',
      'Technical & security: IP address for rate limiting, request logs, error reports, and browser/device information collected by our hosting and monitoring providers.',
      'OAuth: if you sign in with Google, we receive profile information made available by Google through Supabase Auth (such as name and email).',
    ],
  },
  {
    id: 'how-we-use',
    title: '4. How we use your information',
    paragraphs: ['We use personal information to:'],
    bullets: [
      'Create and manage your account and authenticate you securely.',
      'Deliver courses, track progress, resume videos, issue certificates, and provide student dashboards.',
      'Process enrollments and payments for paid courses.',
      'Send transactional messages related to your account or courses.',
      'Provide instructors and administrators with aggregated analytics (enrollments, revenue, lesson retention, engagement).',
      'Protect the Platform against abuse, fraud, and security incidents.',
      'Improve reliability and fix errors.',
      'Comply with legal obligations and enforce our Terms.',
    ],
  },
  {
    id: 'legal-bases',
    title: '5. Legal bases (EEA/UK users)',
    paragraphs: [
      'Where applicable, we rely on: contract performance (providing the LMS), legitimate interests (security, analytics, product improvement), consent (optional analytics cookies and certain marketing if introduced later), and legal obligation.',
    ],
  },
  {
    id: 'sharing',
    title: '6. Sharing with service providers',
    paragraphs: ['We use trusted processors who only receive data needed for their service:'],
    bullets: [
      'Supabase \u2014 database hosting, authentication, file storage, and realtime features.',
      'Stripe \u2014 payment processing for paid course enrollments.',
      'Bunny.net (Bunny Stream) \u2014 video hosting, transcoding, and delivery.',
      'Google \u2014 OAuth sign-in and font delivery (Material Symbols).',
      'Vercel \u2014 frontend hosting and privacy-friendly page analytics (only if you accept analytics cookies).',
      'Sentry \u2014 error and performance monitoring when configured.',
      'Resend \u2014 transactional email delivery.',
      'Twilio \u2014 SMS OTP for phone verification when enabled.',
      'Redis hosting provider \u2014 short-lived caching and rate limiting when enabled.',
    ],
  },
  {
    id: 'cookies',
    title: '7. Cookies & local storage',
    paragraphs: [
      'We use cookies and browser localStorage as described in our Cookie Policy and your cookie preference centre. Your consent choice is stored entirely in localStorage on your device and is never sent to our servers. Essential cookies are required for login and security. Optional categories include functional preferences and analytics.',
      'You can manage optional cookies at any time via the \u201cCookie Preferences\u201d section in Settings or the link in the site footer.',
    ],
    bullets: [
      'Essential (always on): access_token, refresh_token, user_role (httpOnly session cookies); Supabase OAuth/PKCE cookies during Google sign-in; lms:cookie-consent (localStorage consent record).',
      'Functional (optional): lms:user-preferences (theme, sidebar, video quality in localStorage); admin course-creation drafts in localStorage.',
      'Analytics (optional): lms:analytics-buffer (local page view tracking); Vercel Analytics in production for aggregated page views.',
    ],
  },
  {
    id: 'retention',
    title: '8. Data retention',
    paragraphs: [
      'We retain personal information for as long as your account is active and as needed to provide the Platform, comply with law, resolve disputes, and enforce agreements.',
      'Session cookies expire after 60 minutes (access) or 30 days (refresh). Learning and watch event records are retained to support progress and instructor analytics unless deleted under an archival or account removal process.',
      'When an administrator archives a student or course, a JSON snapshot may be stored in our archives for compliance and record-keeping before deletion from active tables.',
    ],
  },
  {
    id: 'security',
    title: '9. Security',
    paragraphs: [
      'We use httpOnly secure cookies for authentication, encrypted connections (HTTPS), access controls, and rate limiting. No method of transmission or storage is 100% secure; please use a strong unique password and enable MFA when available.',
    ],
  },
  {
    id: 'your-rights',
    title: '10. Your rights',
    paragraphs: [
      'Depending on your location, you may have rights to access, correct, delete, restrict, or port your personal data, and to object to certain processing. You may update your name and phone number in Settings. Password reset is available via the forgot-password flow.',
      'Account deletion is currently handled by administrators on request. Contact privacy@al-qudwah.com for data access or deletion requests. We will respond within applicable legal timeframes.',
    ],
  },
  {
    id: 'children',
    title: '11. Children',
    paragraphs: [
      'The Platform is not directed to children under 13 (or the minimum age in your jurisdiction). We do not knowingly collect personal information from children. Contact us if you believe a child has provided data.',
    ],
  },
  {
    id: 'international',
    title: '12. International transfers',
    paragraphs: [
      'Your information may be processed in countries where our providers operate (including the United States and European Union). We rely on appropriate safeguards where required by law.',
    ],
  },
  {
    id: 'changes',
    title: '13. Changes to this Policy',
    paragraphs: [
      'We may update this Policy from time to time. The \u201cLast updated\u201d date at the top will change when we do. Material changes may be notified via the Platform or email where appropriate.',
    ],
  },
];

export const termsSections: LegalSection[] = [
  {
    id: 'agreement',
    title: '1. Agreement to Terms',
    paragraphs: [
      'These Terms and Conditions (\u201cTerms\u201d) govern your access to and use of the Al-Qudwah learning platform (the \u201cPlatform\u201d) operated by Al-Qudwah. By creating an account, enrolling in a course, or using any part of the Platform, you agree to these Terms and our Privacy Policy.',
      'If you do not agree, you must not use the Platform.',
    ],
  },
  {
    id: 'eligibility',
    title: '2. Eligibility',
    paragraphs: [
      'You must be at least 13 years old (or the age required in your country) and able to form a binding contract. You are responsible for ensuring your use complies with local laws.',
    ],
  },
  {
    id: 'accounts',
    title: '3. Accounts & security',
    paragraphs: [
      'You must provide accurate registration information and keep your credentials confidential. You are responsible for activity under your account. Notify us immediately of unauthorized access.',
      'We may suspend or terminate accounts that violate these Terms, pose security risks, or engage in fraud or abuse.',
    ],
  },
  {
    id: 'courses',
    title: '4. Courses & enrollment',
    paragraphs: [
      'Course content is provided for personal, non-commercial learning unless otherwise stated. Enrollment grants you a limited, revocable licence to access purchased or free courses while your enrollment is active.',
      'We may update, reorder, or remove course content. Instructors and administrators control publication, pricing, coupons, and availability.',
    ],
  },
  {
    id: 'payments',
    title: '5. Payments & refunds',
    paragraphs: [
      'Paid courses are billed at the price shown at checkout, including applicable discounts from valid coupon codes. Payments are processed by Stripe. You authorise us and Stripe to charge your selected payment method.',
      'Unless required by law or explicitly stated on the course page, fees are non-refundable once access is granted. Contact support for billing disputes.',
    ],
  },
  {
    id: 'conduct',
    title: '6. Acceptable use',
    paragraphs: ['You agree not to:'],
    bullets: [
      'Share account credentials or resell course access.',
      'Copy, redistribute, record, or publicly share course videos or materials except as expressly permitted.',
      'Upload malware, harass others, or post unlawful content in reviews.',
      'Attempt to bypass access controls, scrape the Platform, or interfere with its operation.',
      'Use the Platform for any unlawful purpose.',
    ],
  },
  {
    id: 'ip',
    title: '7. Intellectual property',
    paragraphs: [
      'The Platform, branding, course materials, videos, and software are owned by Al-Qudwah or its licensors and protected by copyright and other laws. You receive no ownership rights except the limited access licence described above.',
      'Feedback you submit may be used to improve the Platform without obligation to you.',
    ],
  },
  {
    id: 'certificates',
    title: '8. Certificates',
    paragraphs: [
      'Certificates may be issued when you complete course requirements. Verification pages may display your name and course title via a unique token. Do not misrepresent completion or alter certificates.',
    ],
  },
  {
    id: 'disclaimers',
    title: '9. Disclaimers',
    paragraphs: [
      'The Platform and courses are provided \u201cas is\u201d and \u201cas available\u201d. We do not guarantee uninterrupted access, error-free operation, or specific educational outcomes. Islamic educational content is for learning purposes and does not replace qualified scholarly guidance where applicable.',
    ],
  },
  {
    id: 'liability',
    title: '10. Limitation of liability',
    paragraphs: [
      'To the fullest extent permitted by law, Al-Qudwah and its affiliates are not liable for indirect, incidental, special, consequential, or punitive damages, or loss of profits, data, or goodwill. Our total liability for any claim relating to the Platform shall not exceed the greater of (a) amounts you paid us in the 12 months before the claim or (b) USD $100.',
      'Some jurisdictions do not allow certain limitations; in those cases our liability is limited to the maximum permitted by law.',
    ],
  },
  {
    id: 'indemnity',
    title: '11. Indemnity',
    paragraphs: [
      'You agree to indemnify and hold harmless Al-Qudwah from claims arising from your misuse of the Platform or violation of these Terms.',
    ],
  },
  {
    id: 'termination',
    title: '12. Termination',
    paragraphs: [
      'You may stop using the Platform at any time. We may suspend or terminate access for breach of these Terms or legal requirements. Provisions that by nature should survive (intellectual property, disclaimers, liability limits) will survive termination.',
    ],
  },
  {
    id: 'governing-law',
    title: '13. Governing law & disputes',
    paragraphs: [
      'These Terms are governed by the laws applicable in the jurisdiction where Al-Qudwah is established, without regard to conflict-of-law rules. Courts in that jurisdiction shall have exclusive jurisdiction unless mandatory consumer protection laws in your country require otherwise.',
    ],
  },
  {
    id: 'contact',
    title: '14. Contact',
    paragraphs: [
      'Questions about these Terms: privacy@al-qudwah.com',
    ],
  },
];

export const cookiePolicySections: LegalSection[] = [
  {
    id: 'overview',
    title: 'Cookie & local storage overview',
    paragraphs: [
      'We use cookies (small text files) and browser localStorage to provide a fast, personalised learning experience. Your cookie preferences are stored locally on your device \u2014 we never send them to a remote server. This means your choice is remembered instantly on your device across browser sessions.',
      'You can accept all cookies, reject non-essential cookies, or choose individual categories below. You may change your preferences at any time from Settings or the cookie banner link in the footer.',
    ],
  },
  {
    id: 'essential',
    title: 'Essential cookies (required)',
    paragraphs: [
      'These are necessary for login, session security, and OAuth sign-in. They cannot be disabled while using the Platform.',
    ],
    bullets: [
      'access_token \u2014 httpOnly session JWT (\u224860 minutes).',
      'refresh_token \u2014 httpOnly refresh token (\u224830 days).',
      'user_role \u2014 httpOnly role hint for routing.',
      'Supabase PKCE / OAuth cookies \u2014 temporary, during Google sign-in.',
      'lms:cookie-consent \u2014 localStorage record of your cookie choices (never expires until cleared).',
    ],
  },
  {
    id: 'functional',
    title: 'Functional cookies & storage (optional)',
    paragraphs: [
      'Remember UI preferences and save admin course drafts locally. These are stored in browser localStorage on your device and are not transmitted to our servers. Not required for core learning.',
    ],
    bullets: [
      'lms:user-preferences \u2014 sidebar state, theme, video quality, autoplay setting (localStorage, persistent).',
      'lms:create-course-draft:{userId} \u2014 localStorage draft for course creation wizard (admins).',
      'sidebar_state \u2014 remembers sidebar open/closed (cookie, 7 days).',
    ],
  },
  {
    id: 'analytics',
    title: 'Analytics (optional)',
    paragraphs: [
      'Help us understand aggregated traffic and improve the Platform. Analytics data is buffered in localStorage on your device and used to optimise your experience. We do not use this category for advertising or share it with third parties.',
    ],
    bullets: [
      'lms:analytics-buffer \u2014 localStorage buffer of page views and interactions (capped at 50 events, never sent to external servers).',
      'Vercel Analytics \u2014 privacy-oriented page view metrics in production only (when enabled).',
    ],
  },
  {
    id: 'cross-browser',
    title: 'Cross-browser on the same device',
    paragraphs: [
      'Because preferences are stored in browser localStorage, each browser on your device maintains its own consent record. You will be asked once per browser. Your choices do not transfer between different browsers but remain persistent within the same browser indefinitely.',
    ],
  },
  {
    id: 'manage',
    title: 'Managing your preferences',
    paragraphs: [
      'You can update or withdraw cookie consent at any time via the \u201cCookie Preferences\u201d section in your account Settings page, or by clicking the cookie preferences link in the site footer. Clearing your browser storage will reset your consent choices.',
    ],
  },
];
