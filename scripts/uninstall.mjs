import { existsSync, rmSync } from 'node:fs';
import { resolvePaths } from '../lib/paths.mjs';

const purgeData = process.argv.includes('--purge-data');
const { pluginsInstallDir, ownDataDir } = resolvePaths();

if (existsSync(pluginsInstallDir)) {
  rmSync(pluginsInstallDir, { recursive: true, force: true });
  console.log(`Removed plugin directory: ${pluginsInstallDir}`);
} else {
  console.log(`Plugin directory not found: ${pluginsInstallDir}`);
}

if (purgeData) {
  if (existsSync(ownDataDir)) {
    rmSync(ownDataDir, { recursive: true, force: true });
    console.log(`Removed plugin data directory: ${ownDataDir}`);
  }
} else {
  console.log(`Plugin data preserved at: ${ownDataDir} (pass --purge-data to delete it as well).`);
}
