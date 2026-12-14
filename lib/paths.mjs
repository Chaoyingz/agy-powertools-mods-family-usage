import { homedir } from 'node:os';
import { join } from 'node:path';

export const PLUGIN_ID = 'agy-powertools-mods-family-usage';

export function resolvePaths({ home = homedir(), env = process.env } = {}) {
  const geminiRoot = env?.GEMINI_HOME || join(home, '.gemini');
  const appDataDir = env?.ANTIGRAVITY_APP_DATA_DIR || join(geminiRoot, 'antigravity');
  const pluginDataRoot = join(appDataDir, 'plugin_data');
  return {
    home,
    geminiRoot,
    appDataDir,
    powertoolsDataDir: join(pluginDataRoot, 'agy-powertools'),
    ownDataDir: join(pluginDataRoot, PLUGIN_ID),
    pluginsInstallDir: join(geminiRoot, 'config', 'plugins', PLUGIN_ID)
  };
}
