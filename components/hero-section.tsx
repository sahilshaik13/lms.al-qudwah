'use client';

import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/auth-context';

export function HeroSection() {
  const { isAuthenticated } = useAuth();

  return (
    <section className="relative w-full py-12 md:py-24 lg:py-32 border-b border-border">
      <div className="container mx-auto max-w-screen-2xl px-4">
        <div className="mx-auto max-w-3xl space-y-6 text-center">
          <div className="space-y-2">
            <h1 className="text-4xl font-bold tracking-tighter sm:text-5xl md:text-6xl">
              Learn From <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-600 to-cyan-600">Faris Al Hammadi</span>
            </h1>
            <p className="mx-auto max-w-2xl text-xl text-muted-foreground">
              Master web development, design, and business skills through comprehensive, industry-standard courses.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-4 justify-center pt-4">
            {isAuthenticated ? (
              <>
                <Button asChild size="lg" className="bg-blue-600 hover:bg-blue-700">
                  <Link href="/courses">Browse Courses</Link>
                </Button>
                <Button asChild variant="outline" size="lg">
                  <Link href="/dashboard">My Learning</Link>
                </Button>
              </>
            ) : (
              <>
                <Button asChild size="lg" className="bg-blue-600 hover:bg-blue-700">
                  <Link href="/courses">Explore Courses</Link>
                </Button>
                <Button asChild variant="outline" size="lg">
                  <Link href="/auth/signup">Get Started</Link>
                </Button>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
