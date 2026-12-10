import { execAsync, IGNORED_DIRS, capOutput } from './utils.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';

async function readTree2Levels(rootDir) {
  const lines = [];
  let topEntries;
  try {
    topEntries = await fs.readdir(rootDir, { withFileTypes: true });
  } catch (err) {
    return [`Error reading directory: ${err.message}`];
  }
  topEntries.sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name));
  for (const entry of topEntries) {
    if (IGNORED_DIRS.has(entry.name)) continue;
    if (entry.isDirectory()) {
      lines.push(`${entry.name}/`);
      try {
        const sub = await fs.readdir(path.join(rootDir, entry.name), { withFileTypes: true });
        sub.sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name));
        for (const child of sub.slice(0, 12)) {
          if (IGNORED_DIRS.has(child.name)) continue;
          lines.push(`  ${child.name}${child.isDirectory() ? '/' : ''}`);
        }
        if (sub.length > 12) lines.push(`  ... (+${sub.length - 12} more)`);
      } catch {}
    } else if (entry.isFile()) {
      lines.push(entry.name);
    }
    if (lines.length >= 70) {
      lines.push('... [tree truncated]');
      break;
    }
  }
  return lines;
}

async function detectManifestScripts(rootDir) {
  const out = [];
  try {
    const pkg = JSON.parse(await fs.readFile(path.join(rootDir, 'package.json'), 'utf8'));
    if (pkg.scripts && typeof pkg.scripts === 'object') {
      const pairs = Object.entries(pkg.scripts).slice(0, 12).map(([k, v]) => `${k}: ${String(v).slice(0, 60)}`);
      if (pairs.length) out.push(`package.json scripts:\n  ${pairs.join('\n  ')}`);
    }
  } catch {}
  for (const marker of ['Cargo.toml', 'pyproject.toml', 'go.mod', 'Makefile']) {
    try {
      await fs.access(path.join(rootDir, marker));
      out.push(`detected: ${marker}`);
    } catch {}
  }
  return out;
}

/** Return a compact workspace snapshot (git status, 2-level tree, project scripts) in one call. */
export async function projectSnapshot({ cwd = process.cwd(), maxChars = 3500 } = {}) {
  const baseCwd = path.resolve(cwd);
  const [tree, manifests, gitBranch, gitStatus] = await Promise.all([
    readTree2Levels(baseCwd),
    detectManifestScripts(baseCwd),
    execAsync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: baseCwd, timeoutMs: 4000 }),
    execAsync('git', ['status', '--short'], { cwd: baseCwd, timeoutMs: 4000 }),
  ]);

  const parts = [`Workspace: ${baseCwd}`];
  if (gitBranch.code === 0) {
    const dirty = gitStatus.code === 0 ? gitStatus.stdout.trim().split(/\r?\n/).filter(Boolean) : [];
    parts.push(`Git: branch=${gitBranch.stdout.trim()} | dirty=${dirty.length}`);
    if (dirty.length) parts.push(`Changed:\n  ${dirty.slice(0, 15).join('\n  ')}${dirty.length > 15 ? `\n  ... (+${dirty.length - 15} more)` : ''}`);
  }
  if (manifests.length) parts.push(manifests.join('\n'));
  parts.push(`Tree:\n${tree.join('\n')}`);
  return capOutput(parts.join('\n\n'), maxChars);
}

/** Summarize git diff stats, changed files, and quick risk checks for code review. */
export async function diffSummary({ cwd = process.cwd(), base = '', maxChars = 6000 } = {}) {
  const baseCwd = path.resolve(cwd);
  const diffArgs = base ? ['diff', '--stat', base] : ['diff', '--stat'];
  const [statusRes, unstagedStat, stagedStat, recentLog] = await Promise.all([
    execAsync('git', ['status', '--short'], { cwd: baseCwd, timeoutMs: 5000 }),
    execAsync('git', diffArgs, { cwd: baseCwd, timeoutMs: 5000 }),
    execAsync('git', ['diff', '--cached', '--stat'], { cwd: baseCwd, timeoutMs: 5000 }),
    execAsync('git', ['log', '-n', '3', '--oneline'], { cwd: baseCwd, timeoutMs: 5000 }),
  ]);

  if (statusRes.code !== 0) {
    return `Not a git repository or git unavailable: ${(statusRes.stderr || '').trim()}`;
  }

  const lines = [`Diff Summary (${baseCwd})`];
  if (recentLog.code === 0 && recentLog.stdout.trim()) {
    lines.push(`Recent Commits:\n${recentLog.stdout.trim()}`);
  }
  const st = statusRes.stdout.trim();
  lines.push(`Working Tree:\n${st || '(clean)'}`);
  if (stagedStat.code === 0 && stagedStat.stdout.trim()) {
    lines.push(`Staged Diff Stat:\n${stagedStat.stdout.trim()}`);
  }
  if (unstagedStat.code === 0 && unstagedStat.stdout.trim()) {
    lines.push(`Unstaged Diff Stat:\n${unstagedStat.stdout.trim()}`);
  }
  return capOutput(lines.join('\n\n'), maxChars);
}
