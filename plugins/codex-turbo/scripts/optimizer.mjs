#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectUsageSummary } from '../mcp/telemetry.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = path.resolve(__dirname, '..');

export function getCodexHome(customHome) {
  return path.resolve(customHome || process.env.CODEX_HOME || path.join(os.homedir(), '.codex'));
}

async function dirSizeBytes(dirPath) {
  let total = 0;
  const stack = [dirPath];
  while (stack.length) {
    const cur = stack.pop();
    let entries;
    try { entries = await fs.readdir(cur, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      const full = path.join(cur, e.name);
      if (e.isDirectory()) stack.push(full);
      else if (e.isFile()) {
        try { total += (await fs.stat(full)).size; } catch {}
      }
    }
  }
  return total;
}

function checkBinary(name) {
  const cmd = process.platform === 'win32' ? 'where.exe' : 'which';
  const res = spawnSync(cmd, [name], { encoding: 'utf8', windowsHide: true, timeout: 3000 });
  if (res.status !== 0 || !res.stdout) return null;
  return res.stdout.split(/\r?\n/).map(s => s.trim()).find(Boolean) || null;
}

export function resolveDesktopDataDir() {
  if (process.platform === 'win32' && process.env.APPDATA) return path.join(process.env.APPDATA, 'Codex');
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support', 'Codex');
  return path.join(os.homedir(), '.config', 'Codex');
}

async function scanDesktopCacheCandidates(desktopDir) {
  const names = ['Cache', 'Code Cache', 'GPUCache', 'DawnGraphiteCache', 'DawnWebGPUCache', path.join('Service Worker', 'CacheStorage')];
  const items = [];
  for (const rel of names) {
    const full = path.join(desktopDir, rel);
    const bytes = await dirSizeBytes(full);
    if (bytes > 1024 * 1024) items.push({ kind: 'desktop-cache', path: full, bytes });
  }
  return items;
}

/** Find safe cleanup candidates inside CODEX_HOME without touching user source code. */
export async function scanCleanupCandidates(codexHome, { minSessionMB = 50, minAgeDays = 7 } = {}) {
  const candidates = { buildArtifacts: [], staleCaches: [], largeOldSessions: [] };

  const worktreesDir = path.join(codexHome, 'worktrees');
  const walkBuildDirs = async (dir, depth = 0) => {
    if (depth > 4) return;
    let entries;
    try { entries = await fs.readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      const full = path.join(dir, e.name);
      if (e.name === 'target') {
        const hasTag = await fs.access(path.join(full, 'CACHEDIR.TAG')).then(() => true, () => false);
        if (hasTag) {
          candidates.buildArtifacts.push({ path: full, kind: 'cargo-target', bytes: await dirSizeBytes(full) });
          continue;
        }
      } else if (e.name === 'node_modules') {
        candidates.buildArtifacts.push({ path: full, kind: 'node_modules', bytes: await dirSizeBytes(full) });
        continue;
      }
      await walkBuildDirs(full, depth + 1);
    }
  };
  await walkBuildDirs(worktreesDir);

  try {
    const rootEntries = await fs.readdir(codexHome, { withFileTypes: true });
    for (const e of rootEntries) {
      if (e.isFile() && e.name.startsWith('..codex-global-state.json.tmp-')) {
        const full = path.join(codexHome, e.name);
        candidates.staleCaches.push({ path: full, kind: 'tmp-state', bytes: (await fs.stat(full)).size });
      }
    }
  } catch {}

  const catalogDir = path.join(codexHome, 'cache', 'remote_plugin_catalog');
  try {
    const files = (await fs.readdir(catalogDir, { withFileTypes: true }))
      .filter(e => e.isFile())
      .map(e => path.join(catalogDir, e.name));
    const stats = await Promise.all(files.map(async f => ({ path: f, stat: await fs.stat(f) })));
    stats.sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs);
    for (const old of stats.slice(1)) {
      candidates.staleCaches.push({ path: old.path, kind: 'old-catalog-cache', bytes: old.stat.size });
    }
  } catch {}

  const sessionsDir = path.join(codexHome, 'sessions');
  const cutoffMs = Date.now() - minAgeDays * 86400_000;
  const minBytes = minSessionMB * 1024 * 1024;
  const walkSessions = async dir => {
    let entries;
    try { entries = await fs.readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) await walkSessions(full);
      else if (e.isFile()) {
        try {
          const st = await fs.stat(full);
          if (st.size >= minBytes && st.mtimeMs < cutoffMs) {
            candidates.largeOldSessions.push({ path: full, bytes: st.size, mtime: st.mtime.toISOString() });
          }
        } catch {}
      }
    }
  };
  await walkSessions(sessionsDir);
  return candidates;
}

/** Patch config.toml cleanly to preserve reasoning depth, enable memories, and optionally slim plugins. */
export function patchConfigToml(raw, { reasoningEffort = null, enableMemories = true, slimPlugins = false } = {}) {
  let text = String(raw || '').replace(/\r\n/g, '\n');

  if (reasoningEffort) {
    if (/^model_reasoning_effort\s*=.*$/m.test(text)) {
      text = text.replace(/^model_reasoning_effort\s*=.*$/m, `model_reasoning_effort = "${reasoningEffort}"`);
    } else {
      text = `model_reasoning_effort = "${reasoningEffort}"\n${text}`;
    }
  }

  if (enableMemories) {
    if (/^\[features\]/m.test(text)) {
      if (!/^memories\s*=/m.test(text)) {
        text = text.replace(/^\[features\]\s*$/m, '[features]\nmemories = true');
      }
    } else {
      text = `${text.trimEnd()}\n\n[features]\nmemories = true\n`;
    }
  }

  if (!/^\[profiles\.deep\]/m.test(text)) {
    text = `${text.trimEnd()}\n\n[profiles.deep]\nmodel_reasoning_effort = "high"\n`;
  }
  if (!/^\[profiles\.fast\]/m.test(text)) {
    text = `${text.trimEnd()}\n\n[profiles.fast]\nmodel_reasoning_effort = "low"\n`;
  }

  if (slimPlugins) {
    const heavy = [
      'unified-computer-use@openai-bundled',
      'computer-use@openai-bundled',
      'chrome@openai-bundled',
      'documents@openai-primary-runtime',
      'pdf@openai-primary-runtime',
      'spreadsheets@openai-primary-runtime',
      'presentations@openai-primary-runtime',
      'template-creator@openai-primary-runtime',
    ];
    for (const id of heavy) {
      const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`(\\[plugins\\."${escaped}"\\]\\s*\\nenabled\\s*=\\s*)true`, 'm');
      text = text.replace(re, '$1false');
    }
    text = text.replace(/^(NODE_REPL_LAZY_TRUSTED_WORKER\s*=\s*)"0"/m, '$1"1"');
  }

  return `${text.trimEnd()}\n`;
}

async function runStatus(codexHome) {
  const rg = checkBinary('rg');
  const codex = checkBinary('codex');
  const dirs = ['sessions', 'worktrees', 'plugins', 'archived_sessions', 'cache', 'generated_images', '.tmp'];
  const sizes = {};
  for (const d of dirs) {
    sizes[d] = Number(((await dirSizeBytes(path.join(codexHome, d))) / (1024 * 1024)).toFixed(2));
  }
  const hasAgents = await fs.access(path.join(codexHome, 'AGENTS.md')).then(() => true, () => false);
  const candidates = await scanCleanupCandidates(codexHome);
  return {
    codexHome,
    nodeVersion: process.version,
    ripgrep: rg || 'missing (install BurntSushi.ripgrep or brew/apt ripgrep)',
    codexCli: codex || 'not in PATH',
    hasGlobalAgentsMd: hasAgents,
    folderSizesMB: sizes,
    cleanupCandidates: candidates,
  };
}

async function runClean(codexHome, { dryRun = true, archiveSessions = false, archiveDir, desktopCache = false } = {}) {
  const candidates = await scanCleanupCandidates(codexHome);
  const actions = [];
  for (const item of [...candidates.buildArtifacts, ...candidates.staleCaches]) {
    if (!dryRun) await fs.rm(item.path, { recursive: true, force: true });
    actions.push({ action: dryRun ? 'would-remove' : 'removed', kind: item.kind, path: item.path, mb: Number((item.bytes / (1024 * 1024)).toFixed(2)) });
  }
  if (desktopCache) {
    const uiCaches = await scanDesktopCacheCandidates(resolveDesktopDataDir());
    const running = !dryRun && isCodexRunning();
    for (const item of uiCaches) {
      if (running) {
        actions.push({ action: 'skipped-codex-running', kind: item.kind, path: item.path, mb: Number((item.bytes / (1024 * 1024)).toFixed(2)) });
      } else {
        if (!dryRun) await fs.rm(item.path, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
        actions.push({ action: dryRun ? 'would-remove' : 'removed', kind: item.kind, path: item.path, mb: Number((item.bytes / (1024 * 1024)).toFixed(2)) });
      }
    }
  }
  if (archiveSessions && candidates.largeOldSessions.length > 0) {
    const destRoot = path.resolve(archiveDir || path.join(codexHome, 'archived_sessions'));
    if (!dryRun) await fs.mkdir(destRoot, { recursive: true });
    for (const s of candidates.largeOldSessions) {
      const dest = path.join(destRoot, path.basename(s.path));
      if (!dryRun) await fs.rename(s.path, dest);
      actions.push({ action: dryRun ? 'would-archive' : 'archived', path: s.path, dest, mb: Number((s.bytes / (1024 * 1024)).toFixed(2)) });
    }
  }
  return { dryRun, actions };
}

async function runTune(codexHome, { slimPlugins = false, dryRun = false } = {}) {
  const cfgPath = path.join(codexHome, 'config.toml');
  let raw = '';
  try { raw = await fs.readFile(cfgPath, 'utf8'); } catch {}
  const patched = patchConfigToml(raw, { slimPlugins });
  if (!dryRun) {
    await fs.mkdir(codexHome, { recursive: true });
    if (raw) await fs.writeFile(`${cfgPath}.bak`, raw, 'utf8');
    await fs.writeFile(cfgPath, patched, 'utf8');
  }
  return { configPath: cfgPath, dryRun, backedUp: Boolean(raw && !dryRun), slimPlugins };
}

async function installAgents(codexHome, { force = false } = {}) {
  const src = path.join(PLUGIN_ROOT, 'templates', 'AGENTS.global.md');
  const dest = path.join(codexHome, 'AGENTS.md');
  const exists = await fs.access(dest).then(() => true, () => false);
  if (exists && !force) {
    return { installed: false, reason: 'AGENTS.md already exists (pass --force to backup and replace)', path: dest };
  }
  if (exists) await fs.copyFile(dest, `${dest}.bak`);
  await fs.mkdir(codexHome, { recursive: true });
  await fs.copyFile(src, dest);
  return { installed: true, backedUp: exists, path: dest };
}

function isCodexRunning() {
  if (process.platform === 'win32') {
    const res = spawnSync('tasklist', ['/FI', 'IMAGENAME eq ChatGPT.exe', '/NH'], { encoding: 'utf8', windowsHide: true, timeout: 3000 });
    return Boolean(res.stdout && /ChatGPT\.exe/i.test(res.stdout));
  }
  const res = spawnSync('pgrep', ['-f', 'Codex|codex'], { encoding: 'utf8', timeout: 3000 });
  return res.status === 0;
}

function findCodexExecutable() {
  const inPath = checkBinary('codex');
  if (inPath) return inPath;
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
    const binDir = path.join(process.env.LOCALAPPDATA, 'OpenAI', 'Codex', 'bin');
    try {
      for (const d of fsSync.readdirSync(binDir)) {
        const candidate = path.join(binDir, d, 'codex.exe');
        if (fsSync.existsSync(candidate)) return candidate;
      }
    } catch {}
  }
  return null;
}

function validateConfigWithCli(codexExe, codexHome) {
  if (!codexExe) return { checked: false, ok: true };
  const res = spawnSync(codexExe, ['--strict-config', 'doctor'], {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 15000,
    env: { ...process.env, CODEX_HOME: codexHome },
  });
  const combined = `${res.stdout || ''}\n${res.stderr || ''}`.trim();
  const hasConfigError = /config could not be loaded|TOML parse error|Error loading config/i.test(combined);
  if (res.status === 0 && !hasConfigError) return { checked: true, ok: true };
  if (hasConfigError) return { checked: true, ok: false, error: combined.slice(0, 400) };
  return { checked: false, ok: true };
}

/** Validate and self-heal Codex state JSON, config.toml, and stale lock files before launch. */
export async function repairCodexState(codexHome, { dryRun = false, checkProcess = true, validateCli = true } = {}) {
  const actions = [];
  const statePath = path.join(codexHome, '.codex-global-state.json');
  const stateBak = path.join(codexHome, '.codex-global-state.json.bak');
  const stateLastGood = path.join(codexHome, '.codex-global-state.json.last-good');

  const tryReadValidJson = async p => {
    try {
      const raw = await fs.readFile(p, 'utf8');
      JSON.parse(raw);
      return raw;
    } catch {
      return null;
    }
  };

  if (await fs.access(statePath).then(() => true, () => false)) {
    const validRaw = await tryReadValidJson(statePath);
    if (validRaw) {
      if (!dryRun) await fs.writeFile(stateLastGood, validRaw, 'utf8');
      actions.push({ item: '.codex-global-state.json', status: 'ok' });
    } else {
      const recovery = (await tryReadValidJson(stateLastGood)) || (await tryReadValidJson(stateBak));
      if (recovery) {
        if (!dryRun) {
          await fs.copyFile(statePath, `${statePath}.corrupt.${Date.now()}`);
          await fs.writeFile(statePath, recovery, 'utf8');
        }
        actions.push({ item: '.codex-global-state.json', status: dryRun ? 'would-restore' : 'restored-from-backup' });
      } else {
        actions.push({ item: '.codex-global-state.json', status: 'corrupt-no-backup' });
      }
    }
  }

  const cfgPath = path.join(codexHome, 'config.toml');
  const cfgLastGood = path.join(codexHome, 'config.toml.last-good.bak');
  const cfgBak = path.join(codexHome, 'config.toml.bak');
  if (await fs.access(cfgPath).then(() => true, () => false)) {
    let rawCfg = await fs.readFile(cfgPath, 'utf8');
    const badStubRe = /\r?\n?\[mcp_servers\.cua_repl\]\r?\ncommand\s*=\s*['"][^'"]*ChatGPT\.exe['"]\r?\nenabled\s*=\s*false\r?\n?/g;
    if (badStubRe.test(rawCfg)) {
      rawCfg = rawCfg.replace(badStubRe, '\n');
      if (!dryRun) await fs.writeFile(cfgPath, `${rawCfg.trimEnd()}\n`, 'utf8');
      actions.push({ item: 'config.toml[cua_repl-stub]', status: dryRun ? 'would-clean' : 'cleaned' });
    }

    const codexExe = validateCli ? findCodexExecutable() : null;
    const check = validateConfigWithCli(codexExe, codexHome);
    if (check.checked && check.ok) {
      if (!dryRun) await fs.writeFile(cfgLastGood, rawCfg, 'utf8');
      actions.push({ item: 'config.toml', status: 'ok' });
    } else if (check.checked && !check.ok) {
      const fallback = await fs.access(cfgLastGood).then(() => cfgLastGood, () => null) || await fs.access(cfgBak).then(() => cfgBak, () => null);
      if (fallback && !dryRun) {
        await fs.copyFile(cfgPath, `${cfgPath}.corrupt.${Date.now()}`);
        await fs.copyFile(fallback, cfgPath);
      }
      actions.push({ item: 'config.toml', status: fallback ? (dryRun ? 'would-restore' : 'restored-from-backup') : 'invalid', error: check.error });
    }
  }

  const running = checkProcess && isCodexRunning();
  if (!running) {
    const lockDirs = [path.join(codexHome, 'thread-writer-locks'), path.join(codexHome, '.tmp')];
    for (const dir of lockDirs) {
      let entries;
      try { entries = await fs.readdir(dir, { withFileTypes: true }); } catch { continue; }
      for (const e of entries) {
        if (!e.isFile() || !e.name.endsWith('.lock') || e.name === '.coordination.lock') continue;
        const full = path.join(dir, e.name);
        if (!dryRun) await fs.rm(full, { force: true });
        actions.push({ item: full, status: dryRun ? 'would-unlock' : 'unlocked' });
      }
    }
    try {
      for (const e of await fs.readdir(codexHome, { withFileTypes: true })) {
        if (e.isFile() && e.name.startsWith('..codex-global-state.json.tmp-')) {
          const full = path.join(codexHome, e.name);
          if (!dryRun) await fs.rm(full, { force: true });
          actions.push({ item: e.name, status: dryRun ? 'would-clean' : 'cleaned' });
        }
      }
    } catch {}
  } else {
    actions.push({ item: 'locks', status: 'skipped-codex-running' });
  }

  return { codexHome, dryRun, codexRunning: running, actions };
}

function launchCodexDesktop() {
  const codexExe = findCodexExecutable();
  if (!codexExe) return false;
  const child = spawn(codexExe, ['app'], { detached: true, stdio: 'ignore', windowsHide: true });
  child.unref();
  return true;
}

const PROFILE_NAME_RE = /^[a-zA-Z0-9_-]{1,32}$/;

/** Save, list, or switch isolated Codex account/config profiles under ~/.codex/profiles/. */
export async function manageProfile(codexHome, action = 'list', name = '') {
  const profilesDir = path.join(codexHome, 'profiles');
  if (action === 'list') {
    let entries = [];
    try {
      entries = (await fs.readdir(profilesDir, { withFileTypes: true }))
        .filter(e => e.isDirectory())
        .map(e => e.name);
    } catch {}
    return { profilesDir, profiles: entries };
  }
  if (!PROFILE_NAME_RE.test(name)) {
    throw new Error('Invalid profile name (use 1..32 chars: a-z, A-Z, 0-9, -, _).');
  }
  const targetDir = path.join(profilesDir, name);
  const managedFiles = ['auth.json', 'config.toml'];

  if (action === 'save') {
    await fs.mkdir(targetDir, { recursive: true });
    const saved = [];
    for (const f of managedFiles) {
      const src = path.join(codexHome, f);
      if (await fs.access(src).then(() => true, () => false)) {
        await fs.copyFile(src, path.join(targetDir, f));
        saved.push(f);
      }
    }
    return { action: 'saved', profile: name, files: saved, path: targetDir };
  }

  if (action === 'use') {
    const exists = await fs.access(targetDir).then(() => true, () => false);
    if (!exists) throw new Error(`Profile not found: ${name}`);
    const switched = [];
    for (const f of managedFiles) {
      const src = path.join(targetDir, f);
      const dest = path.join(codexHome, f);
      if (await fs.access(src).then(() => true, () => false)) {
        if (await fs.access(dest).then(() => true, () => false)) {
          await fs.copyFile(dest, `${dest}.pre-switch.bak`);
        }
        await fs.copyFile(src, dest);
        switched.push(f);
      }
    }
    return { action: 'switched', profile: name, files: switched };
  }

  throw new Error('Unknown profile action (expected: list | save | use).');
}

async function main() {
  const args = process.argv.slice(2);
  const cmd = args[0] && !args[0].startsWith('-') ? args[0] : 'status';
  const hasFlag = f => args.includes(f);
  const getArg = name => {
    const i = args.indexOf(name);
    return i >= 0 && args[i + 1] ? args[i + 1] : undefined;
  };
  const codexHome = getCodexHome(getArg('--codex-home'));

  let result;
  if (cmd === 'status' || cmd === 'doctor') result = await runStatus(codexHome);
  else if (cmd === 'clean') {
    result = await runClean(codexHome, {
      dryRun: hasFlag('--dry-run') || !hasFlag('--apply'),
      archiveSessions: hasFlag('--archive-sessions'),
      archiveDir: getArg('--archive-dir'),
      desktopCache: hasFlag('--desktop-cache'),
    });
  } else if (cmd === 'tune') {
    result = await runTune(codexHome, { slimPlugins: hasFlag('--slim-plugins'), dryRun: hasFlag('--dry-run') });
  } else if (cmd === 'install-agents') {
    result = await installAgents(codexHome, { force: hasFlag('--force') });
  } else if (cmd === 'usage') {
    result = await collectUsageSummary({
      codexHome,
      days: Number(getArg('--days')) || 7,
      recent: Number(getArg('--recent')) || 15,
      currency: getArg('--currency') || 'USD',
    });
  } else if (cmd === 'repair') {
    result = await repairCodexState(codexHome, { dryRun: hasFlag('--dry-run') });
    if (hasFlag('--launch') && !hasFlag('--dry-run')) {
      result.launched = launchCodexDesktop();
    }
  } else if (cmd === 'profile') {
    result = await manageProfile(codexHome, args[1] || 'list', args[2] || '');
  } else {
    console.error('Usage: node optimizer.mjs <status|usage|repair|profile|clean|tune|install-agents> ...');
    process.exit(1);
  }
  console.log(JSON.stringify(result, null, 2));
}

function isDirectCliRun() {
  if (!process.argv[1]) return false;
  try {
    const a = fsSync.realpathSync(process.argv[1]);
    const b = fsSync.realpathSync(fileURLToPath(import.meta.url));
    return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
  } catch {
    return false;
  }
}

if (isDirectCliRun()) {
  void main();
}
