<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="plugins/codex-turbo/assets/logo-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="plugins/codex-turbo/assets/logo.svg" />
    <img src="plugins/codex-turbo/assets/logo.svg" alt="codex-turbo logo" width="76" height="76" />
  </picture>
  <h1>codex-turbo</h1>
  <p><strong>专为 OpenAI Codex（CLI &amp; 桌面端）打造的零依赖提速、省 Token、思考效率与磁盘/内存优化插件</strong></p>
  <p>
    <img src="https://img.shields.io/badge/version-0.1.0-38BDF8?style=flat-square&labelColor=0F172A" alt="Version" />
    <img src="https://img.shields.io/badge/node-%3E%3D20-22C55E?style=flat-square&logo=node.js&logoColor=white&labelColor=0F172A" alt="Node.js >= 20" />
    <img src="https://img.shields.io/badge/runtime%20deps-0-38BDF8?style=flat-square&labelColor=0F172A" alt="Zero Dependencies" />
    <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-475569?style=flat-square&labelColor=0F172A" alt="Platforms" />
    <img src="https://img.shields.io/badge/license-MIT-22C55E?style=flat-square&labelColor=0F172A" alt="MIT License" />
  </p>
  <p><a href="README.md">English</a> · <strong>简体中文</strong> · <a href="#快速开始">快速开始</a> · <a href="#核心功能">核心功能</a> · <a href="#批处理工具一览">批处理工具</a> · <a href="#磁盘与配置优化器">优化器</a> · <a href="CHANGELOG.md">更新日志</a></p>
</div>

---

**`codex-turbo`** 是一个零第三方依赖、MIT 协议开源的 **OpenAI Codex 原生插件**，不修改 Codex 客户端安装包，专注解决日常使用中最常见的四个痛点：

| 常见痛点 | `codex-turbo` 的解决方式 |
| :--- | :--- |
| **来回轮次多、额度消耗快** | 通过本地批处理工具把多次检索、看结构、改多处文件和跑测试合并到一次调用（返回严格限制在 `<= 8.8 KB`） |
| **思考很久但结果不如意** | 内置高效工程工作流与精简 `AGENTS.md` 模板：先定位后读取、失败两次立刻换思路、改完必跑测试验证 |
| **缺 `ripgrep` 导致搜代码慢** | 自动调用系统 `rg` 极速检索，未安装时无缝回退纯 Node.js |
| **工作区与历史滚大占满 C 盘** | 安全清理工作树中带标记的 Rust `target/` 与 `node_modules/`（不删源码）、归档超大旧会话、调优 `config.toml` |

---

## 快速开始

**环境要求：** **Node.js >= 20**（免 `npm install`）。推荐配合 [`ripgrep` (`rg`)](https://github.com/BurntSushi/ripgrep) 使用（Windows 可用 `winget install BurntSushi.ripgrep.MSVC`）。

### 方式一：Codex 原生插件市场安装（推荐）

```bash
# 将 mrhwrn0504 替换为你的 GitHub 用户名
codex plugin marketplace add https://github.com/mrhwrn0504/codex-turbo
codex plugin add codex-turbo@codex-turbo
```

### 方式二：克隆后用统一脚本安装

```bash
git clone https://github.com/mrhwrn0504/codex-turbo.git
cd codex-turbo
```

**Windows (PowerShell)：**
```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
```

**macOS / Linux：**
```sh
sh ./install.sh
```

### 方式三：发给 Agent 自动安装

> 请帮我安装 `codex-turbo`（`https://github.com/mrhwrn0504/codex-turbo`），先阅读 `docs/INSTALL_AGENT.md` 完成安装，再运行 `npm test` 和 `node ./plugins/codex-turbo/scripts/optimizer.mjs status` 汇报结果。

---

## 核心功能

### 批处理工具一览（`codex_turbo` MCP）

| 工具 | 用途 | 关键保障 |
| :--- | :--- | :--- |
| `batch_search` | 1 次并发执行最多 20 个文本、正则、路径或只读 `git` 查询 | 优先调用 `ripgrep`，缺失自动回退纯 Node |
| `quick_outline` | 一次提取最多 40 个文件的函数/章节行号大纲 | 避免盲目把整份大文件读进上下文 |
| `read_slices` | 一次精准读取多处指定行号片段（`path:start-end`） | 输出严格控制在 `<= 8.8 KB` |
| `apply_edits` | 多文件/多处原子修改或新建文件，可顺带执行 `verify` 验证 | 默认失败整批回滚（支持 `bestEffort: true`） |
| `run_checks` | 并发运行最多 12 条构建/测试/检查命令 | 自动折叠冗余日志，只保留关键报错 |
| `usage_stats` | 读取本地会话统计累计 Token、缓存命中率、上下文窗口占用、限额与 API 参考费用 | 完全离线解析，支持 USD / CNY |

### 高效思考与交付规范（`turbo-workflow` + `AGENTS.global.md`）
- **先定位后读取**：跳过 `node_modules`、`target`、`dist`、`.git` 等大目录。
- **立标准再动手**：改前明确验证命令；同一方向连续两次失败立即止损换路线。
- **改完必测**：以真实运行结果交付，不凭印象汇报。

### 磁盘与配置优化器

```bash
# 1. 体检 ~/.codex 磁盘占用、ripgrep 状态与可清理项
node ./plugins/codex-turbo/scripts/optimizer.mjs status

# 查看近 7 天累计 Token、缓存命中率、上下文窗口占用与 API 参考费用（支持 CNY）
node ./plugins/codex-turbo/scripts/optimizer.mjs usage --days 7 --currency CNY

# 2. 预览 / 执行安全清理（仅清理 worktree 编译残留与过期缓存，不动用户源码）
node ./plugins/codex-turbo/scripts/optimizer.mjs clean --dry-run
node ./plugins/codex-turbo/scripts/optimizer.mjs clean --apply

# 3. 调优 config.toml（自动备份 config.toml.bak，默认 reasoning=medium，开启 memories，新增 deep/fast 档位）
node ./plugins/codex-turbo/scripts/optimizer.mjs tune --slim-plugins

# 4. 安装精简全局 AGENTS.md 模板
node ./plugins/codex-turbo/scripts/optimizer.mjs install-agents

# 5. 启动前自检与防报错修复（自动备份/恢复损坏状态文件、清死锁、可选拉起 Codex）
node ./plugins/codex-turbo/scripts/optimizer.mjs repair --launch
```

> **关于运行内存的说明**：Codex 桌面端基于桌面浏览器外壳运行，打开界面本身就会占用约 `700–900 MB`；`--slim-plugins` 可关闭多余后台重型插件减轻负载，若追求极致低内存（约 `100–150 MB`）可直接在终端运行 `codex`。

---

## 运行测试

```bash
npm test
```

## 开源协议

[MIT](LICENSE)
