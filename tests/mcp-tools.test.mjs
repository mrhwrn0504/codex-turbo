import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { runChecks } from '../plugins/codex-turbo/mcp/checks.mjs';
import { applyEdits } from '../plugins/codex-turbo/mcp/edits.mjs';
import { quickOutline, readSlices } from '../plugins/codex-turbo/mcp/outline.mjs';
import { batchSearch } from '../plugins/codex-turbo/mcp/search.mjs';
import { recallHistory } from '../plugins/codex-turbo/mcp/memory.mjs';
import { projectSnapshot, diffSummary } from '../plugins/codex-turbo/mcp/snapshot.mjs';
import { MAX_INLINE_BYTES, capOutput, dedupeLogLines } from '../plugins/codex-turbo/mcp/utils.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SERVER_PATH = path.resolve(__dirname, '../plugins/codex-turbo/mcp/server.mjs');

test('batchSearch, quickOutline, readSlices, applyEdits (with atomic rollback), and runChecks', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-turbo-mcp-'));
  try {
    await fs.writeFile(
      path.join(tmp, 'sample.js'),
      [
        'export function alpha(x) {',
        '  return x + 1;',
        '}',
        '',
        'export function beta(y) {',
        '  return y * 2;',
        '}',
      ].join('\n'),
      'utf8',
    );
    await fs.writeFile(path.join(tmp, 'notes.md'), '# Title\n\n## Details\nhello turbo\n', 'utf8');

    const searchRes = await batchSearch({
      cwd: tmp,
      queries: [
        { type: 'text', pattern: 'alpha' },
        { type: 'glob', pattern: '*.md' },
      ],
    });
    assert.match(searchRes, /sample\.js:1:/);
    assert.match(searchRes, /notes\.md/);
    assert.ok(Buffer.byteLength(searchRes, 'utf8') <= MAX_INLINE_BYTES);

    const outlineRes = await quickOutline({ cwd: tmp, paths: ['sample.js', 'notes.md'] });
    assert.match(outlineRes, /L1: export function alpha/);
    assert.match(outlineRes, /L3: ## Details/);

    const sliceRes = await readSlices({ cwd: tmp, lineRanges: ['sample.js:5-7'] });
    assert.match(sliceRes, /5: export function beta/);

    await assert.rejects(
      () => applyEdits({
        cwd: tmp,
        edits: [
          { path: 'sample.js', hunks: [{ target: 'return x + 1;', replacement: 'return x + 99;' }] },
          { path: 'missing.js', hunks: [{ target: 'nope', replacement: 'ok' }] },
        ],
      }),
      /aborted/,
    );
    const unchanged = await fs.readFile(path.join(tmp, 'sample.js'), 'utf8');
    assert.match(unchanged, /return x \+ 1;/);

    const editRes = await applyEdits({
      cwd: tmp,
      diff: true,
      edits: [
        { path: 'sample.js', hunks: [{ target: 'return x + 1;', replacement: 'return x + 42;' }] },
        { path: 'created.txt', create: 'ok\n' },
      ],
      verify: 'node -e "console.log(42)"',
    });
    assert.match(editRes, /Applied 2 file\(s\)/);
    assert.match(editRes, /Verify \(PASS/);

    const driftedRes = await applyEdits({
      cwd: tmp,
      edits: [{ path: 'sample.js', hunks: [{ startLine: 1, endLine: 2, target: 'return y * 2;', replacement: 'return y * 3;' }] }],
    });
    assert.match(driftedRes, /Applied 1 file\(s\)/);

    await assert.rejects(
      () => applyEdits({
        cwd: tmp,
        edits: [{ path: 'sample.js', hunks: [{ target: 'export function alpha(x) {\n  return x + 999;', replacement: 'x' }] }],
      }),
      /nearest: L1: export function alpha/,
    );

    const checkRes = await runChecks({
      cwd: tmp,
      commands: [
        { name: 'ok1', command: 'node -e "console.log(1)"' },
        { name: 'ok2', command: 'node -e "console.log(2)"' },
      ],
    });
    assert.match(checkRes, /Checks: 2\/2 passed/);
  } finally {
    await fs.rm(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test('MCP stdio server responds to initialize, tools/list, and tools/call', async () => {
  const child = spawn('node', [SERVER_PATH], { stdio: ['pipe', 'pipe', 'pipe'] });
  try {
    const responses = [];
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('MCP server timeout')), 15000);
      let buf = '';
      child.stdout.on('data', chunk => {
        buf += chunk.toString('utf8');
        const lines = buf.split(/\r?\n/);
        buf = lines.pop() || '';
        for (const l of lines) {
          if (!l.trim()) continue;
          responses.push(JSON.parse(l));
          if (responses.length === 3) {
            clearTimeout(timer);
            resolve();
          }
        }
      });
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} })}\n`);
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} })}\n`);
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'run_checks', arguments: { commands: [{ name: 'echo', command: 'node -e "console.log(123)"' }] } } })}\n`);
    });

    assert.equal(responses[0].result.serverInfo.name, 'codex-turbo');
    assert.equal(responses[1].result.tools.length, 9);
    assert.match(responses[2].result.content[0].text, /Checks: 1\/1 passed/);
  } finally {
    child.kill();
  }
});

test('projectSnapshot, dedupeLogLines, and capOutput spill cache work cleanly', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-turbo-snap-'));
  try {
    await fs.writeFile(path.join(tmp, 'package.json'), JSON.stringify({ name: 'demo', scripts: { test: 'node --test' } }), 'utf8');
    await fs.mkdir(path.join(tmp, 'src'), { recursive: true });
    await fs.writeFile(path.join(tmp, 'src', 'index.js'), 'export const x = 1;\n', 'utf8');

    const snap = await projectSnapshot({ cwd: tmp });
    assert.match(snap, /package\.json scripts:/);
    assert.match(snap, /src\//);

    const diffRes = await diffSummary({ cwd: process.cwd() });
    assert.match(diffRes, /Diff Summary \(/);
    assert.match(diffRes, /Recent Commits:|Working Tree:/);
    assert.ok(Buffer.byteLength(diffRes, 'utf8') <= MAX_INLINE_BYTES);

    const deduped = dedupeLogLines('warn: same\nwarn: same\nwarn: same\nerr: unique');
    assert.equal(deduped, 'warn: same (x3)\nerr: unique');

    const prevCodexHome = process.env.CODEX_HOME;
    process.env.CODEX_HOME = tmp;
    try {
      const capped = capOutput('A'.repeat(12000), 1000);
      assert.ok(Buffer.byteLength(capped, 'utf8') <= MAX_INLINE_BYTES);
      assert.match(capped, /Full output saved:/);

      await fs.mkdir(path.join(tmp, 'sessions', '2026', '12', '10'), { recursive: true });
      await fs.writeFile(
        path.join(tmp, 'sessions', '2026', '12', '10', 'rollout-demo.jsonl'),
        `${JSON.stringify({ type: 'event_msg', payload: { type: 'user_message', message: 'Fix sqlite lock timeout in worker' } })}\n`,
        'utf8',
      );
      const recalled = await recallHistory({ query: 'sqlite timeout', codexHome: tmp });
      assert.match(recalled, /Recall History \(1 match/);
      assert.match(recalled, /Fix sqlite lock timeout/);
    } finally {
      if (prevCodexHome === undefined) delete process.env.CODEX_HOME;
      else process.env.CODEX_HOME = prevCodexHome;
    }
  } finally {
    await fs.rm(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
