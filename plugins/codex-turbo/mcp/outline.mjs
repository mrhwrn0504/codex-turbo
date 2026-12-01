import fs from 'node:fs/promises';
import path from 'node:path';
import { capOutput, resolveScopedPath } from './utils.mjs';

const CODE_SYMBOL_PATTERNS = [
  /^\s*(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/,
  /^\s*(?:export\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/,
  /^\s*(?:export\s+)?(?:interface|type|enum)\s+([A-Za-z_$][\w$]*)/,
  /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/,
  /^\s*(?:async\s+)?def\s+([A-Za-z_]\w*)\s*\(/,
  /^\s*class\s+([A-Za-z_]\w*)/,
  /^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?(?:fn|struct|enum|trait|impl|mod)\s+([A-Za-z_][\w:<>]*)/,
  /^\s*func\s+(?:\([^)]+\)\s+)?([A-Za-z_]\w*)\s*\(/,
];

function extractOutlineLines(filePath, raw) {
  const ext = path.extname(filePath).toLowerCase();
  const lines = raw.split(/\r?\n/);
  const items = [];

  if (ext === '.md' || ext === '.mdx') {
    for (let i = 0; i < lines.length; i++) {
      const m = /^(#{1,4})\s+(.+)$/.exec(lines[i]);
      if (m) items.push(`L${i + 1}: ${m[1]} ${m[2].trim()}`);
    }
  } else if (ext === '.json') {
    for (let i = 0; i < lines.length; i++) {
      const m = /^ {0,4}"([^"]+)"\s*:/.exec(lines[i]);
      if (m) items.push(`L${i + 1}: "${m[1]}"`);
    }
  } else if (ext === '.yml' || ext === '.yaml' || ext === '.toml') {
    for (let i = 0; i < lines.length; i++) {
      const m = /^(?:\[([^\]]+)\]|([A-Za-z0-9_.-]+)\s*:)/.exec(lines[i]);
      if (m) items.push(`L${i + 1}: ${m[1] ? `[${m[1]}]` : m[2]}`);
    }
  } else {
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      for (const re of CODE_SYMBOL_PATTERNS) {
        const m = re.exec(line);
        if (m) {
          items.push(`L${i + 1}: ${line.trim().slice(0, 100)}`);
          break;
        }
      }
    }
  }
  return { totalLines: lines.length, items: items.slice(0, 80) };
}

/** Generate compact symbol/section outlines for up to 40 files. */
export async function quickOutline({ cwd = process.cwd(), paths = [], maxChars } = {}) {
  if (!Array.isArray(paths) || paths.length === 0 || paths.length > 40) {
    throw new Error('paths must be an array of 1..40 file paths.');
  }
  const baseCwd = path.resolve(cwd);
  const sections = await Promise.all(paths.map(async p => {
    try {
      const full = resolveScopedPath(baseCwd, p);
      const raw = await fs.readFile(full, 'utf8');
      const { totalLines, items } = extractOutlineLines(full, raw);
      const header = `## ${p} (${totalLines} lines)`;
      return items.length ? `${header}\n${items.join('\n')}` : `${header}\n(no top-level symbols detected)`;
    } catch (err) {
      return `## ${p}\nError: ${err.message}`;
    }
  }));
  return capOutput(sections.join('\n\n'), maxChars);
}

function parseLineRanges(lineRanges = []) {
  return lineRanges.map(spec => {
    const idx = spec.lastIndexOf(':');
    if (idx <= 0) throw new Error(`Invalid lineRanges format: ${spec}`);
    const filePath = spec.slice(0, idx);
    const ranges = spec.slice(idx + 1).split(',').map(part => {
      const [s, e] = part.trim().split('-').map(n => Number.parseInt(n, 10));
      if (!Number.isInteger(s) || s < 1) throw new Error(`Invalid range in ${spec}`);
      return [s, Number.isInteger(e) && e >= s ? e : s];
    });
    return { path: filePath, ranges };
  });
}

/** Read targeted 1-based inclusive line slices across multiple files. */
export async function readSlices({ cwd = process.cwd(), outlines = [], slices = [], lineRanges = [], maxChars } = {}) {
  const baseCwd = path.resolve(cwd);
  const chunks = [];
  if (outlines.length > 0) {
    chunks.push(await quickOutline({ cwd: baseCwd, paths: outlines, maxChars }));
  }
  const combined = [...slices, ...parseLineRanges(lineRanges)];
  if (combined.length > 30) throw new Error('At most 30 slice entries per call.');

  for (const entry of combined) {
    try {
      const full = resolveScopedPath(baseCwd, entry.path);
      const lines = (await fs.readFile(full, 'utf8')).split(/\r?\n/);
      for (const [start, end] of entry.ranges || []) {
        const s = Math.max(1, Number(start) || 1);
        const e = Math.min(lines.length, Math.max(s, Number(end) || s));
        const body = lines.slice(s - 1, e).map((line, i) => `${s + i}: ${line}`).join('\n');
        chunks.push(`## ${entry.path}:${s}-${e}\n${body}`);
      }
    } catch (err) {
      chunks.push(`## ${entry.path}\nError: ${err.message}`);
    }
  }
  if (chunks.length === 0) throw new Error('Provide at least one of outlines, slices, or lineRanges.');
  return capOutput(chunks.join('\n\n'), maxChars);
}
