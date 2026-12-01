import fs from 'node:fs/promises';
import path from 'node:path';
import { capOutput, execAsync, foldHeadTail, resolveScopedPath } from './utils.mjs';

function normalizeNewlines(text, eol) {
  return eol === '\r\n' ? text.replace(/\r?\n/g, '\r\n') : text.replace(/\r\n/g, '\n');
}

function applyHunkToContent(content, hunk) {
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const normContent = content.replace(/\r\n/g, '\n');
  const normTarget = String(hunk.target ?? '').replace(/\r\n/g, '\n');
  const normReplacement = String(hunk.replacement ?? '').replace(/\r\n/g, '\n');
  if (!normTarget) throw new Error('Hunk target must be non-empty.');

  let searchStart = 0;
  let searchEnd = normContent.length;
  if (hunk.startLine || hunk.endLine) {
    const lines = normContent.split('\n');
    const sLine = Math.max(1, Number(hunk.startLine) || 1);
    const eLine = Math.min(lines.length, Number(hunk.endLine) || lines.length);
    searchStart = lines.slice(0, sLine - 1).join('\n').length + (sLine > 1 ? 1 : 0);
    searchEnd = lines.slice(0, eLine).join('\n').length;
  }

  const slice = normContent.slice(searchStart, searchEnd);
  if (hunk.replaceAll) {
    if (!slice.includes(normTarget)) throw new Error('Target not found in bounded range.');
    const replaced = slice.split(normTarget).join(normReplacement);
    return normalizeNewlines(normContent.slice(0, searchStart) + replaced + normContent.slice(searchEnd), eol);
  }

  const firstIdx = slice.indexOf(normTarget);
  if (firstIdx < 0) throw new Error('Target text not found.');
  const secondIdx = slice.indexOf(normTarget, firstIdx + 1);
  if (secondIdx >= 0) throw new Error('Target matched multiple occurrences; pass startLine/endLine or replaceAll.');

  const updated = normContent.slice(0, searchStart) + slice.slice(0, firstIdx) + normReplacement + slice.slice(firstIdx + normTarget.length) + normContent.slice(searchEnd);
  return normalizeNewlines(updated, eol);
}

/** Apply atomic or best-effort multi-file edits with optional inline verification. */
export async function applyEdits({
  cwd = process.cwd(),
  edits = [],
  dryRun = false,
  bestEffort = false,
  diff = false,
  verify = '',
  verifyTimeoutSec = 60,
  maxVerifyChars = 3500,
} = {}) {
  if (!Array.isArray(edits) || edits.length === 0 || edits.length > 50) {
    throw new Error('edits must be an array of 1..50 entries.');
  }
  const baseCwd = path.resolve(cwd);
  const prepared = [];
  const errors = [];

  for (const entry of edits) {
    try {
      const fullPath = resolveScopedPath(baseCwd, entry.path);
      const hasCreate = typeof entry.create === 'string';
      const hasHunks = Array.isArray(entry.hunks) && entry.hunks.length > 0;
      if (hasCreate === hasHunks) throw new Error('Specify exactly one of create or non-empty hunks.');

      let prevContent = null;
      let existed = true;
      try {
        prevContent = await fs.readFile(fullPath, 'utf8');
      } catch {
        existed = false;
      }

      let nextContent;
      if (hasCreate) {
        if (existed && !entry.overwrite) throw new Error('File already exists (set overwrite: true to replace).');
        nextContent = entry.create;
      } else {
        if (!existed) throw new Error('Target file does not exist.');
        nextContent = prevContent;
        for (const hunk of entry.hunks) {
          nextContent = applyHunkToContent(nextContent, hunk);
        }
      }

      prepared.push({ relPath: entry.path, fullPath, existed, prevContent, nextContent, op: hasCreate ? 'created' : `updated (${entry.hunks.length} hunk${entry.hunks.length > 1 ? 's' : ''})` });
    } catch (err) {
      errors.push(`${entry.path}: ${err.message}`);
      if (!bestEffort) throw new Error(`Edit preparation failed (aborted, 0 files written): ${errors.join('; ')}`);
    }
  }

  const lines = [];
  if (!dryRun) {
    const written = [];
    try {
      for (const item of prepared) {
        await fs.mkdir(path.dirname(item.fullPath), { recursive: true });
        await fs.writeFile(item.fullPath, item.nextContent, 'utf8');
        written.push(item);
      }
    } catch (err) {
      if (!bestEffort) {
        for (const item of written.reverse()) {
          try {
            if (item.existed) await fs.writeFile(item.fullPath, item.prevContent, 'utf8');
            else await fs.unlink(item.fullPath);
          } catch {}
        }
      }
      throw new Error(`Write failed${bestEffort ? '' : ' (rolled back)'}: ${err.message}`);
    }
  }

  lines.push(`${dryRun ? '[dryRun] Validated' : 'Applied'} ${prepared.length} file(s):`);
  for (const item of prepared) {
    lines.push(`- ${item.relPath}: ${item.op}`);
    if (diff && item.prevContent !== item.nextContent) {
      const prevLines = (item.prevContent || '').split(/\r?\n/).length;
      const nextLines = item.nextContent.split(/\r?\n/).length;
      lines.push(`  lines: ${prevLines} -> ${nextLines}`);
    }
  }
  if (errors.length) {
    lines.push('Errors:');
    for (const e of errors) lines.push(`- ${e}`);
  }

  if (verify && !dryRun) {
    const timeoutMs = Math.min(150, Math.max(5, Number(verifyTimeoutSec) || 60)) * 1000;
    const shellCmd = process.platform === 'win32'
      ? { cmd: 'powershell.exe', args: ['-NoProfile', '-Command', verify] }
      : { cmd: '/bin/sh', args: ['-lc', verify] };
    const vRes = await execAsync(shellCmd.cmd, shellCmd.args, { cwd: baseCwd, timeoutMs });
    lines.push(`\nVerify (${vRes.code === 0 ? 'PASS' : `FAIL exit=${vRes.code}`}, ${vRes.durationMs}ms):`);
    const vOut = `${vRes.stdout || ''}\n${vRes.stderr || ''}`.trim();
    if (vOut) lines.push(foldHeadTail(vOut, 35, Math.min(3500, Number(maxVerifyChars) || 3500)));
  }

  return capOutput(lines.join('\n'));
}
