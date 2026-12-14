# Agy Family Usage (`agy-powertools-mods-family-usage`)

面向 **Antigravity 2.0 + [agy-powertools](https://github.com/WhiteBr1ck/agy-powertools)** 的**社区伴生插件（Companion Mod）**，让家庭组 / 拼车小队的队长与组员可以实时查看**家庭组共享配额池余量、每位成员消耗归因占比、7×48 高密度热力图与模型分布**，并支持**一键复制给 AGY 的 AI 安装入队指令**与手机只读网页看板。

- **无需 Fork `agy-powertools`**：严格遵循 `agy-powertools-mods-*` 伴生插件规范，与 `agy-powertools` 并排安装，上游升级零冲突。
- **零依赖秒装**：仓库已内置打包好的单文件 `dist/app.html` 与 `dist/mcp-server.mjs`，组员拉取后无需 `npm install`，直接 `node scripts/install.mjs` 即可安装。
- **AGY 一键安装入队指令**：队长生成邀请码后，点击 **「复制 AGY 安装指令」** 发给群友；群友只需粘贴到自己的 Antigravity 输入框发送，AI 就会自动克隆仓库、安装插件并加入家庭组。
- **免费自托管同步**：内置零依赖 Cloudflare Worker + KV 后端，数据掌握在队长自己的 Cloudflare 账号里；自带变更指纹去重，轻松运行在免费额度内。
- **隐私与安全**：仅只读聚合本地脱敏统计数据，**绝不读取或上传 OAuth Token、Refresh Token、系统钥匙串凭据或任何对话正文**。

---

## 一、核心功能

- **家庭组共享配额池 + 成员归因**：针对 Google AI 家庭组共用同一配额池的特点，顶部统一展示 `Gemini` 与 `Claude / GPT` 的 **5h 窗口 / 周限额** 实时剩余百分比与重置时间，并将已用额度按各成员在本池消耗权重分段归因。
- **成员消耗贡献榜**：展示每位成员的占全队消耗百分比、约消耗周池/5h 池点数、主力模型标识（如 `gemini-4-neon`）、Token / 请求数 / 参考费用，点击可展开输入/输出/缓存命中率及分模型明细。
- **7×48 高密度热力图 & 双环形分布图**：近 7 天按半小时粒度展示团队活跃热力图（支持 `Token / 请求 / 费用` 切换），以及按成员 / 按模型的双环形占比图。
- **队长管理与手机只读看板**：
  - 生成限次 / 限时邀请码（默认限 4 人，支持 1 / 4 / 5 / 10 / 不限人数，24h / 7d / 30d / 永久）
  - 一键复制 **AGY 安装指令**、**口令**（`AGYFAM1:...`）或 **邀请链接**
  - 随时作废邀请码、移出成员、开关「组员互看全队消耗归因」与「手机只读网页看板」

---

## 二、组员最简入队方式（推荐：直接发给 AGY）

如果队长已经发给你一段 **AGY 安装指令**，直接复制粘贴到 Antigravity 对话框发送即可，AI 会自动完成克隆、安装插件、加入队伍并上报首次用量。

也可以在终端手动执行（无需 `npm install`）：

```bash
git clone https://github.com/Chaoyingz/agy-powertools-mods-family-usage.git ~/.gemini/antigravity/scratch/agy-powertools-mods-family-usage
node ~/.gemini/antigravity/scratch/agy-powertools-mods-family-usage/scripts/install.mjs
node ~/.gemini/antigravity/scratch/agy-powertools-mods-family-usage/scripts/join.mjs --token "队长发来的 AGYFAM1:... 口令" --nickname "你的昵称"
```

安装完成后，在 **Antigravity 左侧主导航栏**点击 **「家庭组用量」** 即可打开全屏看板。

---

## 三、队长自托管 Cloudflare Worker（仅队长部署一次，约 2 分钟）

```bash
cd worker
cp wrangler.example.toml wrangler.toml
npm install

# 1. 登录你的 Cloudflare 账号
npx wrangler login

# 2. 创建免费 KV 命名空间
npx wrangler kv namespace create FAMILY_KV
```

将输出的 `id` 填入 `worker/wrangler.toml` 中的 `REPLACE_WITH_YOUR_KV_NAMESPACE_ID`，然后部署：

```bash
# 3.（可选）设置建队口令，防止陌生人用你的 Worker 建队
npx wrangler secret put ADMIN_SECRET

# 4. 部署上线
npx wrangler deploy
```

部署成功后，在 Antigravity 左侧栏打开 **「家庭组用量」** → 切到 **「队长建队」** → 填入 Worker 网址与队伍名称即可创建家庭组，随后在 **「邀请管理」** 中生成邀请码并点击 **「复制 AGY 安装指令」** 发给组员。

---

## 四、本地开发与测试

```bash
npm install
npm test        # 构建 dist/ 并运行全部 8 项自动化测试
npm run dev     # 在浏览器本地预览 UI（http://127.0.0.1:18765）
npm run install:local   # 构建并安装到 ~/.gemini/config/plugins/agy-powertools-mods-family-usage
```

---

## 五、安全与运行时范围说明

1. **只读本地路径**：
   - `~/.gemini/antigravity/plugin_data/agy-powertools/accounts.json`（仅读取套餐名、配额分组与脱敏邮箱，绝不读取凭据或系统钥匙串）
   - `~/.gemini/antigravity/plugin_data/agy-powertools/quota-snapshots.json`
   - `~/.gemini/antigravity/plugin_data/agy-powertools/usage-history-cache.json`（仅本地聚合汇总，不上传原始记录）
2. **私有持久化路径**：
   - `~/.gemini/antigravity/plugin_data/agy-powertools-mods-family-usage/state.json`（权限 `0600`）
3. **注册组件**：
   - 仅注册 1 个本地 MCP App Server（`mcp_config.json` -> `dist/mcp-server.mjs`），提供左侧栏全屏入口 `open` 与应用内部 `rpc`，不修改 `app.asar`、不注册 Hook。

---

## 六、完整卸载

```bash
node scripts/uninstall.mjs
# 如需一并删除本地配置文件：
# rm -rf ~/.gemini/antigravity/plugin_data/agy-powertools-mods-family-usage
```
