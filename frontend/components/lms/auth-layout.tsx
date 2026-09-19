import { BrandLogo } from '@/components/lms/brand-logo';
import { MaterialIcon } from '@/components/lms/material-icon';

interface AuthLayoutProps {
  children: React.ReactNode;
  title: string;
  subtitle?: string;
}

export function AuthLayout({ children, title, subtitle }: AuthLayoutProps) {
  return (
    <div className="min-h-screen min-h-[100dvh] flex flex-col bg-background relative overflow-x-hidden overflow-y-auto">
      <div className="absolute inset-0 bg-gradient-to-br from-primary/5 via-transparent to-secondary/5 pointer-events-none" />
      <div className="absolute top-0 right-0 w-96 h-96 bg-primary/5 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-0 left-0 w-80 h-80 bg-secondary/5 rounded-full blur-3xl pointer-events-none" />

      <header className="relative z-10 flex justify-center pt-8 pb-6 sm:pt-12 sm:pb-8">
        <BrandLogo href="/courses" size="auth" />
      </header>

      <main className="relative z-10 flex-1 flex items-start justify-center px-4 pb-8 sm:pb-12">
        <div className="w-full max-w-md">
          <div className="text-center mb-6 sm:mb-8">
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-full border border-primary/30 bg-primary-container/10 mb-4">
              <MaterialIcon name="lock" className="text-primary" size={28} />
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-primary mb-2">{title}</h1>
            {subtitle && <p className="text-muted-foreground">{subtitle}</p>}
          </div>

          <div className="lms-card p-padding-card border-surface-variant shadow-none">{children}</div>
        </div>
      </main>

      <footer className="relative z-10 flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 sm:py-2 text-[11px] text-muted-foreground">
        <span className="shrink-0 font-text-mono uppercase tracking-wide text-primary">
          © {new Date().getFullYear()} Al-Qudwah
        </span>
        <div className="flex shrink-0 flex-wrap justify-end gap-x-3 gap-y-1">
          <a href="/privacy" className="hover:text-primary">
            Privacy
          </a>
          <a href="/terms" className="hover:text-primary">
            Terms
          </a>
          <a href="/cookies" className="hover:text-primary">
            Cookies
          </a>
        </div>
      </footer>
    </div>
  );
}
