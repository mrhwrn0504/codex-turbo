import fs from 'node:fs/promises';
import path from 'node:path';
import { capOutput, execAsync, findRipgrep, globToRegExp, resolveScopedPath, walkFiles } from './utils.mjs';

const ALLOWED_GIT_SUBCOMMANDS = new Set([
  'status', 'diff', 'log', 'show', 'branch', 'rev-parse', 'ls-files', 'blame', 'shortlog', 'describe', 'tag',
]);

function splitShellArgs(input) {
  const args = [];
  let cur = '';
  let quote = null;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quote) {
      if (ch === quote) quote = null;
      else cur += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (/\s/.test(ch)) {
      if (cur) { args.push(cur); cur = ''; }
    } else {
      cur += ch;
    }
  }
  if (cur) args.push(cur);
  return args;
}

async function runGitQuery(cwd, q) {
  const parts = splitShellArgs(String(q.pattern || '').trim());
  const sub = parts[0];
  if (!sub || !ALLOWED_GIT_SUBCOMMANDS.has(sub)) {
    return `Error: git subcommand '${sub || ''}' is not in the read-only allowlist.`;
  }
  const targetDir = q.path ? resolveScopedPath(cwd, q.path) : cwd;
  const res = await execAsync('git', parts, { cwd: targetDir, timeoutMs: 15000 });
  const text = (res.stdout || res.stderr || '').trim();
  return text || '(no output)';
}

async function runGlobOrFuzzy(cwd, q) {
  const targetDir = q.path ? resolveScopedPath(cwd, q.path) : cwd;
  const maxResults = Math.min(200, Math.max(1, Number(q.maxResults) || 40));
  const files = await walkFiles(targetDir);
  const matcher = q.type === 'glob' ? globToRegExp(q.pattern) : null;
  const needle = String(q.pattern || '').toLowerCase();
  const matched = [];
  for (const full of files) {
    const rel = path.relative(targetDir, full).replace(/\\/g, '/');
    const hit = q.type === 'glob'
      ? (matcher.test(rel) || matcher.test(path.basename(rel)))
      : rel.toLowerCase().includes(needle);
    if (hit) matched.push(rel);
    if (matched.length >= maxResults) break;
  }
  return matched.length ? matched.join('\n') : '(no matches)';
}

async function runTextSearchNode(targetDir, q) {
  const maxResults = Math.min(200, Math.max(1, Number(q.maxResults) || 40));
  const files = await walkFiles(targetDir);
  const globRe = q.glob ? globToRegExp(q.glob) : null;
  const flags = q.caseSensitive === false ? 'i' : '';
  const regex = q.type === 'regex'
    ? new RegExp(q.pattern, flags)
    : new RegExp(String(q.pattern).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags);

  const linesOut = [];
  let matches = 0;
  for (const file of files) {
    const rel = path.relative(targetDir, file).replace(/\\/g, '/');
    if (globRe && !globRe.test(rel) && !globRe.test(path.basename(rel))) continue;
    let raw;
    try {
      const stat = await fs.stat(file);
      if (stat.size > 1024 * 1024) continue;
      raw = await fs.readFile(file, 'utf8');
    } catch {
      continue;
    }
    if (raw.includes('\0')) continue;
    const lines = raw.split(/\r?\n/);
    let fileCount = 0;
    for (let i = 0; i < lines.length; i++) {
      if (regex.test(lines[i])) {
        fileCount++;
        matches++;
        if (q.outputMode !== 'files_with_matches' && q.outputMode !== 'count') {
          linesOut.push(`${rel}:${i + 1}: ${lines[i].slice(0, 220)}`);
        }
        if (q.outputMode === 'files_with_matches') break;
        if (matches >= maxResults) break;
      }
    }
    if (fileCount > 0 && q.outputMode === 'files_with_matches') linesOut.push(rel);
    if (fileCount > 0 && q.outputMode === 'count') linesOut.push(`${rel}: ${fileCount}`);
    if (matches >= maxResults) break;
  }
  return linesOut.length ? linesOut.join('\n') : '(no matches)';
}

async function runTextSearch(cwd, q) {
  const targetDir = q.path ? resolveScopedPath(cwd, q.path) : cwd;
  const rg = findRipgrep();
  if (!rg) return runTextSearchNode(targetDir, q);

  const maxResults = Math.min(200, Math.max(1, Number(q.maxResults) || 40));
  const args = ['--no-heading', '--color', 'never', '--max-filesize', '1M'];
  if (q.type !== 'regex') args.push('--fixed-strings');
  if (q.caseSensitive === false) args.push('--ignore-case');
  if (q.glob) args.push('--glob', q.glob);
  if (q.fileType) args.push('--type', q.fileType);
  if (q.contextLines > 0) args.push('--context', String(Math.min(10, q.contextLines)));
  if (q.outputMode === 'files_with_matches') args.push('--files-with-matches');
  else if (q.outputMode === 'count') args.push('--count');
  else args.push('--line-number');
  args.push('--max-count', String(maxResults));
  args.push('--', String(q.pattern), '.');

  const res = await execAsync(rg, args, { cwd: targetDir, timeoutMs: 30000 });
  if (res.timedOut) return runTextSearchNode(targetDir, q);
  if (res.code === 1) return '(no matches)';
  if (res.code !== 0 && res.stderr) return `rg error: ${res.stderr.trim()}`;
  const lines = res.stdout.trim().split(/\r?\n/).slice(0, maxResults);
  return lines.length && lines[0] ? lines.join('\n') : '(no matches)';
}

/** Run up to 20 search/git queries concurrently with compact output. */
export async function batchSearch({ cwd = process.cwd(), queries = [], maxChars } = {}) {
  if (!Array.isArray(queries) || queries.length === 0 || queries.length > 20) {
    throw new Error('queries must be an array of 1..20 items.');
  }
  const baseCwd = path.resolve(cwd);
  const parts = await Promise.all(queries.map(async (q, idx) => {
    const header = `## Query ${idx + 1} [${q.type}] ${q.pattern}`;
    try {
      let body;
      if (q.type === 'git') body = await runGitQuery(baseCwd, q);
      else if (q.type === 'glob' || q.type === 'fuzzy') body = await runGlobOrFuzzy(baseCwd, q);
      else body = await runTextSearch(baseCwd, q);
      return `${header}\n${body}`;
    } catch (err) {
      return `${header}\nError: ${err.message}`;
    }
  }));
  return capOutput(parts.join('\n\n'), maxChars);
}
