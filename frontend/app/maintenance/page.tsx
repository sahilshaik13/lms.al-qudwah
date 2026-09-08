import { getLmsGlobalConfig } from '@/lib/lms-global-config';

export const dynamic = 'force-dynamic';

export default async function MaintenancePage() {
  const config = await getLmsGlobalConfig();

  return (
    <main className="min-h-screen bg-[#0a0a0a] text-white flex items-center justify-center px-6">
      <div className="max-w-md text-center space-y-4">
        <h1 className="text-2xl font-semibold">Maintenance</h1>
        <p className="text-white/70 leading-relaxed">{config.maintenance.message}</p>
      </div>
    </main>
  );
}
