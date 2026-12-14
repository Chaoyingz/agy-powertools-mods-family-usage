import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const distDir = join(root, 'dist');
mkdirSync(distDir, { recursive: true });

// 1. Bundle browser UI into a single self-contained HTML document (zero external assets, strict MCP App CSP compliant)
const uiResult = await esbuild.build({
  entryPoints: [join(root, 'ui', 'app.mjs')],
  bundle: true,
  format: 'iife',
  target: 'es2022',
  minify: true,
  write: false
});

const jsBundle = uiResult.outputFiles[0].text.replace(/<\/script>/gi, '<\\/script>');
const cssText = readFileSync(join(root, 'ui', 'styles.css'), 'utf8');

const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>家庭组用量 · Agy Family Usage</title>
  <style>${cssText}</style>
</head>
<body>
  <div id="app"></div>
  <script>${jsBundle}</script>
</body>
</html>`;

writeFileSync(join(distDir, 'app.html'), html, 'utf8');

// 2. Bundle MCP stdio server into a standalone Node ESM file (zero node_modules required in installed plugin dir)
await esbuild.build({
  entryPoints: [join(root, 'mcp', 'server.mjs')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);"
  },
  outfile: join(distDir, 'mcp-server.mjs')
});

console.log(`Built dist/app.html (${(Buffer.byteLength(html) / 1024).toFixed(1)} KiB) and dist/mcp-server.mjs`);
