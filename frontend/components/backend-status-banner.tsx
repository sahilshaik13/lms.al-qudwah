'use client';

import { AlertCircle, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useBackendHealth } from '@/hooks/use-backend-health';

export function BackendStatusBanner() {
  const { health, checking, refresh, online } = useBackendHealth();

  if (checking && !health) {
    return null;
  }

  if (online) {
    return null;
  }

  return (
    <div className="border-b border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
      <div className="container mx-auto flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-medium">Backend not reachable</p>
            <p className="text-destructive/90">
              {health?.error ?? 'Unable to connect.'} API traffic is proxied via{' '}
              <code className="rounded bg-destructive/10 px-1">/api/v1</code> → port{' '}
              <code className="rounded bg-destructive/10 px-1">8000</code>.
              Run <code className="rounded bg-destructive/10 px-1">.\run.ps1</code> from the project
              root (REST + Frontend terminals), then refresh.
            </p>
          </div>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="border-destructive/40 text-destructive hover:bg-destructive/10"
          onClick={() => void refresh()}
          disabled={checking}
        >
          <RefreshCw className={`mr-2 h-4 w-4 ${checking ? 'animate-spin' : ''}`} />
          Retry
        </Button>
      </div>
    </div>
  );
}
