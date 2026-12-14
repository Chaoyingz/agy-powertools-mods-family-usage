import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { createFamilyController } from '../lib/controller.mjs';
import { resolvePaths } from '../lib/paths.mjs';

const VERSION = '1.4.0';
const APP_URI = 'ui://family-usage/app.html';

function parseDataDirArg(argv) {
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--data-dir=')) return arg.slice('--data-dir='.length);
    if (arg === '--data-dir' && argv[i + 1]) return argv[i + 1];
  }
  return '';
}

function loadAppHtml() {
  const envHtmlPath = process.env.FAMILY_USAGE_APP_HTML;
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    envHtmlPath,
    join(here, 'app.html'),
    join(here, '..', 'dist', 'app.html')
  ].filter(Boolean);

  for (const p of candidates) {
    if (existsSync(p)) {
      return readFileSync(p, 'utf8');
    }
  }
  throw new Error('Built app.html not found. Run `npm run build` first.');
}

async function main() {
  const basePaths = resolvePaths();
  const customDataDir = parseDataDirArg(process.argv.slice(2));
  const paths = {
    ...basePaths,
    ownDataDir: customDataDir || basePaths.ownDataDir
  };

  const controller = createFamilyController({ paths, version: VERSION });
  const server = new McpServer({
    name: 'agy-family-usage',
    version: VERSION
  });

  server.registerResource(
    'family-usage-app',
    APP_URI,
    {
      title: '家庭组用量',
      description: 'Antigravity 家庭组配额、Token 消耗与模型分布工作台',
      mimeType: 'text/html;profile=mcp-app',
      _meta: {
        ui: {
          prefersBorder: false
        }
      }
    },
    async () => ({
      contents: [
        {
          uri: APP_URI,
          mimeType: 'text/html;profile=mcp-app',
          text: loadAppHtml(),
          _meta: {
            ui: {
              prefersBorder: false
            }
          }
        }
      ]
    })
  );

  // Full-page global entrypoint in Antigravity's left sidebar (and callable by model)
  server.registerTool(
    'open',
    {
      title: '家庭组用量',
      description: '打开家庭组用量全屏看板，查看每位成员的配额余量、Token 消耗、模型分布以及管理邀请码。',
      inputSchema: {
        forceSync: z.boolean().optional().describe('打开前是否强制立即同步一次最新本地用量')
      },
      _meta: {
        ui: {
          resourceUri: APP_URI
        },
        'com.google.antigravity/ui': {
          entrypoints: [
            { type: 'global', title: '家庭组用量' }
          ]
        }
      }
    },
    async ({ forceSync } = {}) => {
      if (forceSync) {
        await controller.syncNow({ force: true }).catch(() => {});
      }
      const data = await controller.loadBootstrap({ includeBoard: true });
      const summary = data.state.hasMembership
        ? `已打开「${data.state.teamName || data.state.teamId}」家庭组看板（共 ${data.board?.members?.length || 1} 位成员）。`
        : '已打开家庭组用量页面（当前尚未加入家庭组，可在页面中创建队伍或粘贴邀请口令加入）。';
      return {
        content: [{ type: 'text', text: summary }],
        structuredContent: data
      };
    }
  );

  // App-only RPC tool (hidden from model; callable only by the MCP App UI)
  server.registerTool(
    'rpc',
    {
      title: 'Family Usage App RPC',
      description: 'Internal app-only endpoint for Family Usage UI interactions.',
      inputSchema: {
        action: z.string(),
        payload: z.record(z.string(), z.any()).optional()
      },
      _meta: {
        ui: {
          visibility: ['app']
        }
      }
    },
    async ({ action, payload }) => {
      try {
        const result = await controller.dispatch(action, payload || {});
        return {
          content: [{ type: 'text', text: 'ok' }],
          structuredContent: result
        };
      } catch (err) {
        return {
          isError: true,
          content: [{ type: 'text', text: err?.message || '操作失败' }],
          structuredContent: { error: err?.message || '操作失败' }
        };
      }
    }
  );

  controller.startAutoSyncLoop();
  // Quiet initial background sync shortly after MCP server startup
  setTimeout(() => { void controller.syncNow({ force: false }).catch(() => {}); }, 3000).unref?.();

  const transport = new StdioServerTransport();
  await server.connect(transport);

  const shutdown = () => {
    controller.stopAutoSyncLoop();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch(err => {
  console.error('[agy-family-usage-mcp] Fatal:', err);
  process.exit(1);
});
