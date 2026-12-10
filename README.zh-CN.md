<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="plugins/codex-turbo/assets/logo-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="plugins/codex-turbo/assets/logo.svg" />
    <img src="plugins/codex-turbo/assets/logo.svg" alt="codex-turbo logo" width="68" height="68" />
  </picture>
  <h1>codex-turbo</h1>
  <p><strong>让 OpenAI Codex 更快、更省、更稳、不断片——零依赖本地加速、历史检索与防报错全能插件</strong></p>
  <p>
    <a href="https://github.com/mrhwrn0504/codex-turbo/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/mrhwrn0504/codex-turbo/ci.yml?style=flat-square&label=CI&labelColor=0F172A" alt="CI" /></a>
    <img src="https://img.shields.io/badge/version-0.4.0-38BDF8?style=flat-square&labelColor=0F172A" alt="Version 0.4.0" />
    <img src="https://img.shields.io/badge/MCP%20tools-9%20in%201-0EA5E9?style=flat-square&labelColor=0F172A" alt="9 MCP Tools" />
    <img src="https://img.shields.io/badge/node-%3E%3D20-22C55E?style=flat-square&logo=node.js&logoColor=white&labelColor=0F172A" alt="Node.js >= 20" />
    <img src="https://img.shields.io/badge/runtime%20deps-0-38BDF8?style=flat-square&labelColor=0F172A" alt="Zero Dependencies" />
    <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-475569?style=flat-square&labelColor=0F172A" alt="Platforms" />
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-22C55E?style=flat-square&labelColor=0F172A" alt="MIT License" /></a>
  </p>
  <p>
    <a href="README.md">English</a> · <strong>简体中文</strong> ·
    <a href="#关于-codex-turbo">关于插件</a> ·
    <a href="#核心功能全景">核心功能</a> ·
    <a href="#快速安装">快速安装</a> ·
    <a href="#工具与命令详情">工具详解</a> ·
    <a href="#常见问题">常见问题</a> ·
    <a href="CHANGELOG.md">更新日志</a>
  </p>
</div>

---

## 关于 `codex-turbo`

**`codex-turbo`** 是一个 **100% 本地运行、零第三方依赖、MIT 协议开源** 的 OpenAI Codex 原生插件，不修改 Codex 客户端安装包，也不向任何外部服务器上传数据。

它围绕实际使用 Codex（桌面端与命令行）时最头疼的 5 个问题做了针对性增强：

| 你遇到的痛点 | `codex-turbo` 的解决方式 |
| :--- | :--- |
| **来回轮次多、额度消耗快** | 提供本地批处理工具箱：把多次搜索、大文件大纲、多文件修改、多条测试命令合并成一次调用，返回严格限制在 `<= 8.8 KB` 以内 |
| **提速但不想被“降智”** | 保留完整 `high` 高强度推理能力，只在真正能省轮次的地方做无损批处理；修改出错时自动整批回滚并提示最接近的行号 |
| **看不清 Token、缓存与窗口** | 内置 `usage_stats` 离线统计：直接看累计 Token、缓存命中率、掉缓存轮次、当前上下文窗口百分比、5 小时/周限额与 API 参考费用 |
| **C 盘越用越满、后台太重** | 自动识别并安全清理 `worktrees/` 里带标记的 Rust `target/` 与 `node_modules/`（绝不删源码），支持无损归档超大旧会话 |
| **偶尔报错打不开只能重装** | 自带启动前自检与自愈脚本（`safe-launch` / `repair`）：自动备份正常状态，坏掉时自动还原配置、清理死锁文件再启动 |
| **新会话失忆、多号切换麻烦** | `recall_history` 零数据库秒搜近期历史会话与溢出日志；`profile` 一键备份并切换多套账号配置 |

### 工作原理一览

```mermaid
flowchart LR
  C["OpenAI Codex (CLI / 桌面端)"] --> M["codex_turbo 九合一工具箱 (<=8.8KB)"]
  M --> P["project_snapshot / diff_summary"]
  M --> S["batch_search / quick_outline / read_slices"]
  M --> E["apply_edits (原子回滚 + 漂移找回 + verify)"]
  M --> K["run_checks (并发检查 + 报错折叠)"]
  M --> H["recall_history (零外挂历史/日志检索)"]
  M --> T["usage_stats (Token / 缓存 / 上下文 / 费用)"]
  L["safe-launch / optimizer.mjs"] --> R["启动前自愈 · C 盘瘦身 · 多账号切换"]
```

---

## 核心功能全景

### 1. 九合一本地批处理工具（`codex_turbo` MCP）

| 工具名称 | 核心作用 | 内置安全与省流量设计 |
| :--- | :--- | :--- |
| **`project_snapshot`** | 刚进新项目 1 次拿全两层目录树、Git 状态与常用脚本 | 省掉开局反复 `ls` 探路的 2～3 轮 |
| **`diff_summary`** | 1 次汇总最近提交、工作区状态及暂存/未暂存改动统计 | 方便代码审查与提交前自检，严格限制 `<= 8.8 KB` |
| **`recall_history`** | 按关键词检索最近本地历史会话与超长溢出日志（零外挂数据库） | 0 常驻内存占用，快速找回历史方案与报错上下文 |
| **`batch_search`** | 1 次并发执行最多 `20` 个文本、正则、路径通配、模糊或只读 `git` 查询 | 优先调用原生 `ripgrep`，未安装时自动无缝回退纯 Node.js |
| **`quick_outline`** | 一次提取最多 `40` 个文件的函数/类/标题行号大纲 | 先看结构再精准读，避免盲目把几千行文件塞进上下文 |
| **`read_slices`** | 一次读取多处指定行号片段（如 `path:10-40,80-110`） | 严格限定在工作区目录内，超长自动落盘到本地溢出缓存 |
| **`apply_edits`** | 多文件/多处代码块原子修改或新建，支持顺带跑 `verify` 校验 | 默认失败整批回滚；支持行号漂移自动找回；未匹配时提示最近行号 |
| **`run_checks`** | 并发运行最多 `12` 条构建、类型检查或测试命令 | 自动把重复报错/警告合并成 `(xN)` 再折叠，省掉大量废话 |
| **`usage_stats`** | 离线解析本地会话记录，统计 Token、缓存命中率、上下文窗口与参考费用 | 100% 本地只读，支持 `USD` / `CNY` 切换，未收录定价诚实标出 |

### 2. 一口气干到底工作流（`turbo-workflow` + `AGENTS.global.md`）
- **连续推进不半途甩锅**：只要能自己跑通验证、修完收尾，就一口气把整件事做完，不做到一半停下来让用户自己去跑命令；
- **遇错先复现、查根因不死磕**：修 Bug 先复现或跑测试定位真因再动手，同一思路连续两次失败立刻切换方案。
- **保留深度推理 + 高信噪比通俗汇报**：绝不牺牲思考深度，汇报结论先行、去掉废话与多余黑话，所有改动实测通过再交付。
- **模糊需求先对齐（`align-requirements`）**：仅在目标不明确或高风险改动时简明确认 2～3 个关键选择，需求明确时直接开干不废话。

### 3. 运行体检、C 盘瘦身与启动防报错（`optimizer.mjs` + `safe-launch`）
- **安全清理 C 盘**：只清理 `worktrees/` 下带 `CACHEDIR.TAG` 的编译缓存与 `node_modules/`、过期插件目录缓存和根目录残余临时文件，**完整保留你的源码与未提交改动**。
- **超大旧会话归档**：把超过 `50 MB` 且超过 `7` 天的老旧会话无损移动到指定归档目录。
- **启动前自愈（防打不开重装）**：
  - 每次正常运行时自动保存 `.codex-global-state.json.last-good` 与 `config.toml.last-good.bak`；
  - 发现状态文件截断、配置损坏或残余异常项时，自动还原最近一次完好备份并清理旧锁文件。
- **多账号/配置一键切换（`profile`）**：支持 `profile save/list/use <name>` 一键保存并切换多套 `auth.json` 与 `config.toml`。

---

## 快速安装

**环境要求：** **Node.js >= 20**（零第三方 npm 依赖）。推荐安装 [`ripgrep` (`rg`)](https://github.com/BurntSushi/ripgrep)（Windows：`winget install BurntSushi.ripgrep.MSVC`）。

### 方式一：Codex 原生插件市场安装（推荐）

```bash
codex plugin marketplace add https://github.com/mrhwrn0504/codex-turbo
codex plugin add codex-turbo@codex-turbo
```

### 方式二：克隆源码安装

```bash
git clone https://github.com/mrhwrn0504/codex-turbo.git
cd codex-turbo
```

- **Windows (PowerShell)**：`powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1`
- **macOS / Linux**：`sh ./install.sh`

### 方式三：发给 Agent 自动安装

> 请帮我安装 `codex-turbo`（`https://github.com/mrhwrn0504/codex-turbo`），先阅读 `docs/INSTALL_AGENT.md` 完成安装，再运行 `npm test` 和 `node ./plugins/codex-turbo/scripts/optimizer.mjs status` 汇报结果。

---

## 工具与命令详情

```bash
# 1. 查看本地 ~/.codex 磁盘占用、ripgrep 状态与可清理项
node ./plugins/codex-turbo/scripts/optimizer.mjs status

# 2. 查看近 7 天累计 Token、缓存命中率、上下文窗口占用与 API 参考费用（支持 CNY / USD）
node ./plugins/codex-turbo/scripts/optimizer.mjs usage --days 7 --currency CNY

# 3. 预览 / 执行安全清理（仅清理 worktree 编译缓存与过期缓存，不动用户源码）
node ./plugins/codex-turbo/scripts/optimizer.mjs clean --dry-run
node ./plugins/codex-turbo/scripts/optimizer.mjs clean --apply

# 4. 启动前自检与防报错修复（加上 --launch 可在修复后直接启动 Codex）
node ./plugins/codex-turbo/scripts/optimizer.mjs repair --launch

# 5. 安装精简全局 AGENTS.md / 调优 config.toml（自动备份 config.toml.bak）
node ./plugins/codex-turbo/scripts/optimizer.mjs install-agents
node ./plugins/codex-turbo/scripts/optimizer.mjs tune --slim-plugins
```

Windows 用户也可以直接双击 [safe-launch.cmd](plugins/codex-turbo/scripts/safe-launch.cmd)（macOS/Linux 使用 [safe-launch.sh](plugins/codex-turbo/scripts/safe-launch.sh)）作为防报错安全启动入口。

---

## 常见问题

- **为什么 Codex 桌面端打开就会占 700～900 MB 内存？**
  Codex 桌面端本身是基于 Electron/Chromium 浏览器外壳构建的，打开界面即会包含主进程、画面渲染、显卡与网络等进程；如果做纯代码或纯查文献任务想把内存压到 `~150 MB`，直接在终端运行 `codex` 即可。
- **查文献需要开本地很多浏览器内核吗？**
  不需要。Codex 联网查文献走的是服务端实时搜索能力，与本地桌面外壳的进程数量无关。
- **遇到 `Target text not found` 报错正常吗？**
  这是 `apply_edits` 的原子保护在拦截不匹配修改，保证不会把文件改乱；新版已支持行号偏移自动找回，并在未命中时附带最近似行号提示。

---

## 测试与开源协议

```bash
npm test
```

基于 [MIT](LICENSE) 协议开源。
