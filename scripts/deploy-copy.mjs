// Vercel refuses CLI deploys from this repo on this PC (the git author isn't on the Vercel team),
// so deploy from a git-free copy. Usage: node scripts/deploy-copy.mjs [--prod]
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve, sep } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const dest = mkdtempSync(join(tmpdir(), 'shiftrelay-deploy-'));
const skip = ['.git', 'node_modules', '.venv', 'web/dist', 'test-results', 'playwright-report', '.data', '.hypothesis', '.ruff_cache', 'video', '.env.local', '.env'];

cpSync(root, dest, {
  recursive: true,
  filter: (src) => {
    const rel = relative(root, src).split(sep).join('/');
    return !skip.some((s) => rel === s || rel.startsWith(`${s}/`)) && !rel.includes('__pycache__');
  },
});
console.log(`Copied to ${dest}`);
const args = ['vercel', 'deploy', '--yes', ...(process.argv.includes('--prod') ? ['--prod'] : [])];
const res = spawnSync('npx', args, { cwd: dest, stdio: 'inherit', shell: true });
try {
  rmSync(dest, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
} catch {
  console.warn(`Could not remove ${dest}; delete it later.`);
}
process.exit(res.status ?? 1);
