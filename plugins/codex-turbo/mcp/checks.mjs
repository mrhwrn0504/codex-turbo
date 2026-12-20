import path from 'node:path';
import { capOutput, dedupeLogLines, foldHeadTail, resolveScopedPath, runShellCommand } from './utils.mjs';

export function failureSummary(log) {
  const lines = log.split('\n');
  const index = lines.findIndex(line => /\berror(?:\[\w+\]|\s+[A-Z]+\d+)?\s*:|\bFAILED\b|Traceback \(most recent call last\)|panicked at|异常|错误/i.test(line));
  const summary = foldHeadTail(dedupeLogLines(log), 45, 2200);
  if (index < 0 || summary.split('\n').includes(lines[index])) return summary;
  const context = lines.slice(index, index + 4).join('\n');
  return '[diagnostic]\n' + foldHeadTail(context, 4, 700) + '\n' + foldHeadTail(summary, 30, 1450);
}

/** Run up to 12 independent shell commands concurrently with compact output. */
export async function runChecks({
  cwd = process.cwd(),
  commands = [],
  concurrency = 4,
  timeoutSec = 60,
  outputMode = 'compact',
  successPreview = true,
  maxChars,
} = {}) {
  if (!Array.isArray(commands) || commands.length === 0 || commands.length > 12) {
    throw new Error('commands must be an array of 1..12 items.');
  }
  const baseCwd = path.resolve(cwd);
  const limit = Math.min(8, Math.max(1, Number(concurrency) || 4));
  const results = new Array(commands.length);
  let cursor = 0;

  async function worker() {
    while (cursor < commands.length) {
      const idx = cursor++;
      const spec = commands[idx];
      const cmdCwd = spec.cwd ? resolveScopedPath(baseCwd, spec.cwd) : baseCwd;
      const ms = Math.min(150, Math.max(5, Number(spec.timeoutSec || timeoutSec) || 60)) * 1000;
      const res = await runShellCommand(spec.command, { cwd: cmdCwd, timeoutMs: ms, keepTail: true });
      results[idx] = { name: spec.name || `cmd-${idx + 1}`, command: spec.command, ...res };
    }
  }

  const started = Date.now();
  await Promise.all(Array.from({ length: Math.min(limit, commands.length) }, () => worker()));
  const passed = results.filter(r => r.code === 0).length;
  const out = [`Checks: ${passed}/${results.length} passed (wall: ${Date.now() - started}ms)`];

  if (outputMode === 'compact' && passed < results.length) {
    results.sort((a, b) => Number(a.code === 0) - Number(b.code === 0));
  }
  for (const r of results) {
    const status = r.code === 0 ? 'PASS' : `FAIL (exit ${r.code})`;
    out.push(`\n## [${status}] ${r.name} (${r.durationMs}ms)`);
    const combined = `${r.stdout || ''}\n${r.stderr || ''}`.trim();
    if (r.code !== 0 || outputMode === 'full') {
      out.push(`$ ${r.command}`);
      if (combined) out.push(r.code === 0 ? foldHeadTail(dedupeLogLines(combined), 30, 2200) : failureSummary(combined));
    } else if (combined && successPreview) {
      out.push(foldHeadTail(dedupeLogLines(combined), 4, 320));
    }
  }
  return capOutput(out.join('\n'), maxChars);
}
