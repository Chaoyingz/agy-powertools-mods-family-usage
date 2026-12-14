import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolvePaths } from '../lib/paths.mjs';

const repoRoot = fileURLToPath(new URL('../', import.meta.url));
const { pluginsInstallDir } = resolvePaths();

const RUNTIME_ITEMS = [
  'plugin.json',
  'mcp_config.json',
  'package.json',
  'LICENSE',
  'README.md',
  'assets',
  'dist'
];

if (!existsSync(join(repoRoot, 'dist', 'mcp-server.mjs')) || !existsSync(join(repoRoot, 'dist', 'app.html'))) {
  console.error('Missing build artifacts in dist/. Run `npm run build` first.');
  process.exit(1);
}

if (existsSync(pluginsInstallDir)) {
  rmSync(pluginsInstallDir, { recursive: true, force: true });
}
mkdirSync(pluginsInstallDir, { recursive: true });

for (const item of RUNTIME_ITEMS) {
  const src = join(repoRoot, item);
  if (!existsSync(src)) continue;
  cpSync(src, join(pluginsInstallDir, item), { recursive: true });
}

console.log(`Installed agy-powertools-mods-family-usage to:\n  ${pluginsInstallDir}`);
console.log('Open Antigravity left sidebar -> "家庭组用量" to launch the full-page dashboard.');
