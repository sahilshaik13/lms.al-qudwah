/**
 * Monorepo helper: Vercel builds from the repo root but Next.js writes to frontend/.next.
 * Copy the build output to ./.next so Vercel's Next.js integration can find it.
 */
import { cpSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const src = join(root, 'frontend', '.next');
const dest = join(root, '.next');

if (!existsSync(src)) {
  console.error('[sync-next-output] frontend/.next was not found after build');
  process.exit(1);
}

rmSync(dest, { recursive: true, force: true });
cpSync(src, dest, { recursive: true });
console.log('[sync-next-output] Copied frontend/.next -> .next');
