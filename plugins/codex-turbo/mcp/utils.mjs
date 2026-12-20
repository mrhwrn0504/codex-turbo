import { spawn, spawnSync } from 'node:child_process';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export const MAX_INLINE_BYTES = 8800;
export const DEFAULT_MAX_CHARS = 8200;

export const IGNORED_DIRS = new Set([
  '.git',
  'node_modules',
  'target',
  'dist',
  'build',
  '.next',
  '.nuxt',
  '.cache',
  '.venv',
  'venv',
  '__pycache__',
  '.turbo',
  'coverage',
]);

let cachedRgPath;

/** Locate ripgrep (`rg` / `rg.exe`) once per process. */
export function findRipgrep() {
  if (cachedRgPath !== undefined) return cachedRgPath;
  const cmd = process.platform === 'win32' ? 'where.exe' : 'which';
  const res = spawnSync(cmd, ['rg'], { encoding: 'utf8', windowsHide: true, timeout: 2000 });
  if (res.status === 0 && res.stdout) {
    const first = res.stdout.split(/\r?\n/).map(s => s.trim()).find(Boolean);
    if (first) {
      cachedRgPath = first;
      return cachedRgPath;
    }
  }
  cachedRgPath = null;
  return null;
}

/** Resolve target path and ensure it stays inside `cwd` unless `allowOutside` is enabled. */
export function resolveScopedPath(cwd, targetPath, { allowOutside = process.env.CODEX_TURBO_ALLOW_OUTSIDE_CWD === '1' } = {}) {
  const base = path.resolve(cwd || process.cwd());
  const resolved = path.resolve(base, targetPath || '.');
  if (!allowOutside) {
    const rel = path.relative(base, resolved);
    if (rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) {
      throw new Error(`Path escapes workspace cwd: ${targetPath}`);
    }
  }
  return resolved;
}

function writeSpillFile(fullText) {
  try {
    const codexHome = process.env.CODEX_HOME || path.join(os.homedir(), '.codex');
    const spillDir = path.join(codexHome, 'cache', 'codex-turbo', 'spills');
    fsSync.mkdirSync(spillDir, { recursive: true });
    const name = `spill-${Date.now()}-${process.pid}.log`;
    const fullPath = path.join(spillDir, name);
    fsSync.writeFileSync(fullPath, fullText, 'utf8');
    const existing = fsSync.readdirSync(spillDir)
      .filter(f => f.startsWith('spill-') && f.endsWith('.log'))
      .sort();
    for (const old of existing.slice(0, Math.max(0, existing.length - 20))) {
      try { fsSync.unlinkSync(path.join(spillDir, old)); } catch {}
    }
    return fullPath;
  } catch {
    return null;
  }
}

/** Cap text strictly by UTF-8 byte length and save full output to spill cache when truncated. */
export function capOutput(text, maxChars = DEFAULT_MAX_CHARS) {
  const safeChars = Math.max(400, Math.min(Number(maxChars) || DEFAULT_MAX_CHARS, MAX_INLINE_BYTES));
  const raw = String(text ?? '');
  const overChars = raw.length > safeChars;
  const overBytes = Buffer.byteLength(raw, 'utf8') > MAX_INLINE_BYTES;
  if (!overChars && !overBytes) return raw;

  const spillPath = writeSpillFile(raw);
  const footer = spillPath
    ? `\n... [truncated; Full output saved: ${spillPath}]`
    : '\n... [truncated to <=8.8KB UTF-8]';
  const budgetBytes = MAX_INLINE_BYTES - Buffer.byteLength(footer, 'utf8');

  let body = raw.slice(0, Math.max(100, safeChars - footer.length));
  while (Buffer.byteLength(body, 'utf8') > budgetBytes) {
    const ratio = budgetBytes / Buffer.byteLength(body, 'utf8');
    body = body.slice(0, Math.max(80, Math.floor(body.length * ratio * 0.92)));
  }
  return `${body}${footer}`;
}

/** Collapse consecutive or repeated identical log lines into `<line> (xN)` before folding. */
export function dedupeLogLines(text) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
  const counts = new Map();
  const order = [];
  for (const line of lines) {
    const key = line.trim();
    if (!key) continue;
    if (!counts.has(key)) {
      counts.set(key, { sample: line, count: 0 });
      order.push(key);
    }
    counts.get(key).count++;
  }
  return order.map(k => {
    const entry = counts.get(k);
    return entry.count > 1 ? `${entry.sample} (x${entry.count})` : entry.sample;
  }).join('\n');
}

/** Fold long command output preserving head and tail lines. */
export function foldHeadTail(text, maxLines = 40, maxBytes = 2400) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
  let body;
  if (lines.length <= maxLines) {
    body = lines.join('\n');
  } else {
    const headCount = Math.ceil(maxLines * 0.45);
    const tailCount = maxLines - headCount;
    body = [
      ...lines.slice(0, headCount),
      `... [${lines.length - maxLines} lines omitted] ...`,
      ...lines.slice(-tailCount),
    ].join('\n');
  }
  if (Buffer.byteLength(body, 'utf8') <= maxBytes) return body;
  const marker = '\n... [output folded] ...\n';
  if (maxBytes <= marker.length) return marker.slice(0, Math.max(0, maxBytes));
  const half = Math.floor((maxBytes - marker.length) / 2);
  const bytes = Buffer.from(body);
  let left = half, right = bytes.length - half;
  while ((bytes[left] & 192) === 128) left--;
  while ((bytes[right] & 192) === 128) right++;
  return bytes.toString('utf8', 0, left) + marker + bytes.toString('utf8', right);
}

function capture(current, chunk, limit, keepTail) {
  if (!keepTail) return current.length < limit ? current + chunk : current;
  const next = current + chunk;
  if (next.length <= limit) return next;
  const mark = '\n... [capture limit reached] ...\n';
  const mid = Math.floor(limit / 2);
  return next.slice(0, mid) + mark + next.slice(-(limit - mid - mark.length));
}

/** Run an external command asynchronously with timeout and captured output. */
export function execAsync(command, args, { cwd, timeoutMs = 60000, shell = false, keepTail = false } = {}) {
  return new Promise(resolve => {
    const started = Date.now();
    let stdout = '';
    let stderr = '';
    let settled = false;
    const child = spawn(command, args, {
      cwd,
      shell,
      windowsHide: true,
      env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' },
    });

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { child.kill('SIGTERM'); } catch {}
      resolve({ code: 124, stdout, stderr: `${stderr}\n[Timed out after ${timeoutMs}ms]`.trim(), durationMs: Date.now() - started, timedOut: true });
    }, timeoutMs);

    child.stdout?.setEncoding('utf8');
    child.stderr?.setEncoding('utf8');
    child.stdout?.on('data', chunk => {
      stdout = capture(stdout, chunk, 256 * 1024, keepTail);
    });
    child.stderr?.on('data', chunk => {
      stderr = capture(stderr, chunk, 128 * 1024, keepTail);
    });
    child.on('error', err => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code: 1, stdout, stderr: err.message, durationMs: Date.now() - started, timedOut: false });
    });
    child.on('close', code => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code: code ?? 1, stdout, stderr, durationMs: Date.now() - started, timedOut: false });
    });
  });
}

/** Run a shell command string cross-platform (PowerShell on Windows, /bin/sh on POSIX). */
export function runShellCommand(command, { cwd, timeoutMs = 60000, keepTail = false } = {}) {
  const shellSpec = process.platform === 'win32'
    ? { cmd: 'powershell.exe', args: ['-NoProfile', '-Command', command] }
    : { cmd: '/bin/sh', args: ['-lc', command] };
  return execAsync(shellSpec.cmd, shellSpec.args, { cwd, timeoutMs, keepTail });
}

/** Walk workspace files while skipping ignored build/vendor directories. */
export async function walkFiles(rootDir, { maxFiles = 6000 } = {}) {
  const results = [];
  const queue = [rootDir];
  while (queue.length > 0 && results.length < maxFiles) {
    const dir = queue.shift();
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (results.length >= maxFiles) break;
      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.has(entry.name)) queue.push(path.join(dir, entry.name));
      } else if (entry.isFile()) {
        results.push(path.join(dir, entry.name));
      }
    }
  }
  return results;
}

/** Convert simple glob (`*`, `**`, `?`, `{a,b}`) to RegExp. */
export function globToRegExp(globPattern) {
  let pat = String(globPattern || '*').replace(/\\/g, '/').trim();
  pat = pat.replace(/\{([^{}]+)\}/g, (_, inner) => `(?:${inner.split(',').map(p => p.trim()).join('|')})`);
  let re = '^';
  for (let i = 0; i < pat.length; i++) {
    const c = pat[i];
    if (c === '*') {
      if (pat[i + 1] === '*') {
        re += '.*';
        i++;
        if (pat[i + 1] === '/') i++;
      } else {
        re += '[^/]*';
      }
    } else if (c === '?') {
      re += '[^/]';
    } else if ('^$.|+()[]\\'.includes(c)) {
      re += `\\${c}`;
    } else {
      re += c;
    }
  }
  re += '$';
  return new RegExp(re, 'i');
}
