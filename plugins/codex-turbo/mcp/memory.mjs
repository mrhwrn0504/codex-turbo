import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { capOutput } from './utils.mjs';

function resolveCodexHome(override) {
  return override || process.env.CODEX_HOME || path.join(os.homedir(), '.codex');
}

async function listRecentFiles(dir, cutoffMs, matcher, limit = 60) {
  const found = [];
  async function walk(curr) {
    let entries;
    try { entries = await fs.readdir(curr, { withFileTypes: true }); } catch { return; }
    for (const ent of entries) {
      const full = path.join(curr, ent.name);
      if (ent.isDirectory()) {
        await walk(full);
      } else if (ent.isFile() && matcher(ent.name)) {
        try {
          const st = await fs.stat(full);
          if (st.mtimeMs >= cutoffMs) found.push({ path: full, name: ent.name, mtimeMs: st.mtimeMs });
        } catch {}
      }
    }
  }
  await walk(dir);
  found.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return found.slice(0, limit);
}

import { createReadStream } from 'node:fs';

async function* sessionLines(filePath) {
  if (filePath.endsWith('.zst')) {
    try { yield* await readTextLines(filePath); } catch {}
    return;
  }
  const stream = createReadStream(filePath, { encoding: 'utf8', highWaterMark: 256 * 1024 });
  let tail = '';
  try {
    for await (const chunk of stream) {
      const lines = (tail + chunk).split(/\r?\n/);
      tail = lines.pop();
      for (const line of lines) yield line;
    }
    if (tail) yield tail;
  } catch {
    // A session can disappear during a search.
  } finally {
    stream.destroy();
  }
}

async function readTextLines(filePath) {
  if (filePath.endsWith('.zst')) {
    if (typeof zlib.zstdDecompressSync !== 'function') return [];
    const buf = await fs.readFile(filePath);
    return zlib.zstdDecompressSync(buf).toString('utf8').split(/\r?\n/);
  }
  return (await fs.readFile(filePath, 'utf8')).split(/\r?\n/);
}

function extractReadableText(ev) {
  if (!ev || typeof ev !== 'object') return '';
  if (ev.type === 'event_msg' && ev.payload) {
    if (typeof ev.payload.message === 'string') return ev.payload.message;
    if (typeof ev.payload.text === 'string') return ev.payload.text;
  }
  if (ev.type === 'response_item' && ev.payload?.type === 'message' && Array.isArray(ev.payload.content)) {
    return ev.payload.content
      .map(c => (typeof c?.text === 'string' ? c.text : ''))
      .filter(Boolean)
      .join(' ');
  }
  return '';
}

function makeSnippet(text, terms) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const lower = clean.toLowerCase();
  let hitIdx = -1;
  for (const t of terms) {
    const idx = lower.indexOf(t);
    if (idx !== -1 && (hitIdx === -1 || idx < hitIdx)) hitIdx = idx;
  }
  if (hitIdx === -1) return '';
  const start = Math.max(0, hitIdx - 60);
  const end = Math.min(clean.length, start + 180);
  return `${start > 0 ? '...' : ''}${clean.slice(start, end)}${end < clean.length ? '...' : ''}`;
}

function matchesAllTerms(text, terms) {
  const lower = text.toLowerCase();
  return terms.every(t => lower.includes(t));
}

/** Search recent Codex session history and spill logs locally with zero external DB. */
export async function recallHistory({
  query,
  days = 14,
  maxSessions = 60,
  includeSpills = true,
  maxResults = 10,
  maxChars = 8200,
  codexHome,
} = {}) {
  const q = String(query || '').trim();
  if (!q) throw new Error('recall_history requires a non-empty query.');

  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  const safeDays = Math.max(1, Math.min(Number(days) || 14, 90));
  const safeMax = Math.max(1, Math.min(Number(maxResults) || 10, 25));
  const cutoffMs = Date.now() - safeDays * 86400 * 1000;
  const home = resolveCodexHome(codexHome);

  const hits = [];
  const seen = new Set();

  const sessionFiles = await listRecentFiles(
    path.join(home, 'sessions'),
    cutoffMs,
    name => name.endsWith('.jsonl') || name.endsWith('.jsonl.zst'),
    Math.min(60, Math.max(1, Math.trunc(Number(maxSessions) || 60))),
  );

  for (const file of sessionFiles) {
    if (hits.length >= safeMax) break;
    const dateTag = new Date(file.mtimeMs).toISOString().slice(0, 10);
    const shortName = file.name;

    let lineNumber = 0;
    for await (const line of sessionLines(file.path)) {
      lineNumber++;
      if (hits.length >= safeMax) break;
      if (!line || !matchesAllTerms(line, terms)) continue;
      let text = '';
      try { text = extractReadableText(JSON.parse(line)); } catch {}
      if (!text || !matchesAllTerms(text, terms)) continue;
      const snippet = makeSnippet(text, terms);
      if (!snippet || seen.has(snippet)) continue;
      seen.add(snippet);
      hits.push(`[session ${dateTag} | ${shortName}:${lineNumber}] ${snippet}`);
    }
  }

  if (includeSpills && hits.length < safeMax) {
    const spillFiles = await listRecentFiles(
      path.join(home, 'cache', 'codex-turbo', 'spills'),
      cutoffMs,
      name => name.endsWith('.log'),
      20,
    );
    for (const file of spillFiles) {
      if (hits.length >= safeMax) break;
      let lines;
      try { lines = await readTextLines(file.path); } catch { continue; }
      for (let i = 0; i < lines.length && hits.length < safeMax; i++) {
        const line = lines[i];
        if (!line || !matchesAllTerms(line, terms)) continue;
        const snippet = makeSnippet(line, terms);
        if (!snippet || seen.has(snippet)) continue;
        seen.add(snippet);
        hits.push(`[spill ${file.name}:${i + 1}] ${snippet}`);
      }
    }
  }

  if (hits.length === 0) {
    return `No local history or spill matches for "${q}" in the last ${safeDays} day(s).`;
  }
  return capOutput(
    `Recall History (${hits.length} match(es) for "${q}", last ${safeDays}d):\n\n${hits.join('\n')}`,
    maxChars,
  );
}
