'use client';

import { useEffect } from 'react';
import { AuthProvider } from '@/lib/auth-context';
import { installGlobalErrorHandlers } from '@/lib/global-errors';
import { ThemeProvider } from '@/components/theme-provider';
import { Toaster } from '@/components/ui/sonner';
import { BackendStatusBanner } from '@/components/backend-status-banner';
import { ErrorBoundary } from '@/components/error-boundary';

export function AppProviders({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    installGlobalErrorHandlers();
  }, []);

  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <AuthProvider>
        <ErrorBoundary>
          <BackendStatusBanner />
          {children}
        </ErrorBoundary>
        <Toaster richColors closeButton position="top-right" />
      </AuthProvider>
    </ThemeProvider>
  );
}
