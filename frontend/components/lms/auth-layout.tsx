import { BrandLogo } from '@/components/lms/brand-logo';
import { MaterialIcon } from '@/components/lms/material-icon';

interface AuthLayoutProps {
  children: React.ReactNode;
  title: string;
  subtitle?: string;
}

export function AuthLayout({ children, title, subtitle }: AuthLayoutProps) {
  return (
    <div className="min-h-screen flex flex-col bg-background relative overflow-hidden">
      <div className="absolute inset-0 bg-gradient-to-br from-primary/5 via-transparent to-secondary/5 pointer-events-none" />
      <div className="absolute top-0 right-0 w-96 h-96 bg-primary/5 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-0 left-0 w-80 h-80 bg-secondary/5 rounded-full blur-3xl pointer-events-none" />

      <header className="relative z-10 flex justify-center pt-12 pb-8">
        <BrandLogo href="/auth/login" />
      </header>

      <main className="relative z-10 flex-1 flex items-start justify-center px-4 pb-12">
        <div className="w-full max-w-md">
          <div className="text-center mb-8">
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-full border border-primary/30 bg-primary-container/10 mb-4">
              <MaterialIcon name="lock" className="text-primary" size={28} />
            </div>
            <h1 className="font-display text-3xl font-bold text-primary mb-2">{title}</h1>
            {subtitle && <p className="text-muted-foreground">{subtitle}</p>}
          </div>

          <div className="lms-card p-padding-card border-surface-variant shadow-none">{children}</div>
        </div>
      </main>

      <footer className="relative z-10 text-center py-6 text-xs text-muted-foreground">
        <span className="font-label text-sm text-primary tracking-wide">
          © {new Date().getFullYear()} Al-Qudwah
        </span>
      </footer>
    </div>
  );
}
