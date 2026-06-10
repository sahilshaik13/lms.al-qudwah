'use client';

import { useEffect } from 'react';
import { AuthProvider } from '@/lib/auth-context';
import { purgeLegacyLocalStorage } from '@/lib/auth-session';
import { installGlobalErrorHandlers } from '@/lib/global-errors';
import { ThemeProvider } from '@/components/theme-provider';
import { Toaster } from '@/components/ui/sonner';
import { BackendStatusBanner } from '@/components/backend-status-banner';
import { ErrorBoundary } from '@/components/error-boundary';
import { SearchModal } from '@/components/search-modal';
import { CookieConsentBanner } from '@/components/lms/cookie-consent-banner';
import { hydrateCookieConsentFromServer } from '@/lib/cookie-consent';
import { ConditionalAnalytics } from '@/components/lms/conditional-analytics';
import { LogoutOverlay } from '@/components/lms/logout-overlay';

export function AppProviders({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    purgeLegacyLocalStorage();
    installGlobalErrorHandlers();
    void hydrateCookieConsentFromServer();
  }, []);

  return (
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem disableTransitionOnChange>
      <AuthProvider>
        <ErrorBoundary>
          <BackendStatusBanner />
          {children}
        </ErrorBoundary>
        <SearchModal />
        <LogoutOverlay />
        <CookieConsentBanner />
        <ConditionalAnalytics />
        <Toaster richColors closeButton position="top-right" />
      </AuthProvider>
    </ThemeProvider>
  );
}
