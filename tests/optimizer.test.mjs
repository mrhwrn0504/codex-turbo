import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { manageProfile, patchConfigToml, repairCodexState, scanCleanupCandidates } from '../plugins/codex-turbo/scripts/optimizer.mjs';

test('scanCleanupCandidates detects only tagged Cargo targets and stale caches, preserving source', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-turbo-opt-'));
  try {
    const wt = path.join(tmp, 'worktrees', 'demo', 'repo');
    await fs.mkdir(path.join(wt, 'target', 'debug'), { recursive: true });
    await fs.writeFile(path.join(wt, 'target', 'CACHEDIR.TAG'), 'Signature: 8a477f597d28d172789f06886806bc55\n');
    await fs.writeFile(path.join(wt, 'target', 'debug', 'bin.exe'), '12345');
    await fs.mkdir(path.join(wt, 'src'), { recursive: true });
    await fs.writeFile(path.join(wt, 'src', 'main.rs'), 'fn main() {}');
    await fs.writeFile(path.join(tmp, '..codex-global-state.json.tmp-123'), '{}');

    const res = await scanCleanupCandidates(tmp);
    assert.equal(res.buildArtifacts.length, 1);
    assert.equal(res.buildArtifacts[0].kind, 'cargo-target');
    assert.equal(res.staleCaches.length, 1);
    assert.equal(res.staleCaches[0].kind, 'tmp-state');
  } finally {
    await fs.rm(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test('patchConfigToml tunes reasoning effort, enables memories, adds profiles, and slims plugins', () => {
  const input = [
    'model = "gpt-6-luna"',
    'model_reasoning_effort = "high"',
    '',
    '[plugins."chrome@openai-bundled"]',
    'enabled = true',
    '',
    '[plugins."browser@openai-bundled"]',
    'enabled = true',
    '',
    'NODE_REPL_LAZY_TRUSTED_WORKER = "0"',
  ].join('\n');

  const out = patchConfigToml(input, { slimPlugins: true });
  assert.match(out, /^model_reasoning_effort = "high"$/m);
  assert.match(out, /^memories = true$/m);
  assert.match(out, /\[profiles\.deep\]/);
  assert.match(out, /\[profiles\.fast\]/);
  assert.match(out, /\[plugins\."chrome@openai-bundled"\]\nenabled = false/);
  assert.match(out, /\[plugins\."browser@openai-bundled"\]\nenabled = true/);
  assert.match(out, /^NODE_REPL_LAZY_TRUSTED_WORKER = "1"$/m);
});

test('repairCodexState restores corrupt global state JSON, removes bad cua_repl stub, and clears stale locks', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-turbo-repair-'));
  try {
    await fs.writeFile(path.join(tmp, '.codex-global-state.json'), '{"broken":', 'utf8');
    await fs.writeFile(path.join(tmp, '.codex-global-state.json.bak'), '{"ok":true}', 'utf8');
    await fs.writeFile(
      path.join(tmp, 'config.toml'),
      'model = "gpt-6-luna"\n\n[mcp_servers.cua_repl]\ncommand = \'C:\\Program Files\\WindowsApps\\OpenAI.Codex\\app\\ChatGPT.exe\'\nenabled = false\n',
      'utf8',
    );
    await fs.mkdir(path.join(tmp, 'thread-writer-locks'), { recursive: true });
    await fs.writeFile(path.join(tmp, 'thread-writer-locks', '.coordination.lock'), '');
    await fs.writeFile(path.join(tmp, 'thread-writer-locks', 'stale-thread.lock'), '');

    const res = await repairCodexState(tmp, { checkProcess: false, validateCli: false });
    const restored = JSON.parse(await fs.readFile(path.join(tmp, '.codex-global-state.json'), 'utf8'));
    assert.deepEqual(restored, { ok: true });

    const cfg = await fs.readFile(path.join(tmp, 'config.toml'), 'utf8');
    assert.doesNotMatch(cfg, /\[mcp_servers\.cua_repl\]/);
    assert.equal(await fs.access(path.join(tmp, 'thread-writer-locks', '.coordination.lock')).then(() => true, () => false), true);
    assert.equal(await fs.access(path.join(tmp, 'thread-writer-locks', 'stale-thread.lock')).then(() => true, () => false), false);
    assert.ok(res.actions.some(a => a.status === 'restored-from-backup'));
  } finally {
    await fs.rm(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test('manageProfile saves, lists, and switches auth/config profiles cleanly', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-turbo-prof-'));
  try {
    await fs.writeFile(path.join(tmp, 'auth.json'), '{"token":"work"}', 'utf8');
    await fs.writeFile(path.join(tmp, 'config.toml'), 'model = "gpt-work"\n', 'utf8');
    const savedWork = await manageProfile(tmp, 'save', 'work');
    assert.equal(savedWork.action, 'saved');

    await fs.writeFile(path.join(tmp, 'auth.json'), '{"token":"personal"}', 'utf8');
    await fs.writeFile(path.join(tmp, 'config.toml'), 'model = "gpt-personal"\n', 'utf8');
    await manageProfile(tmp, 'save', 'personal');

    const listed = await manageProfile(tmp, 'list');
    assert.deepEqual(listed.profiles.sort(), ['personal', 'work']);

    const switched = await manageProfile(tmp, 'use', 'work');
    assert.equal(switched.action, 'switched');
    assert.equal(await fs.readFile(path.join(tmp, 'auth.json'), 'utf8'), '{"token":"work"}');
    assert.equal(await fs.readFile(path.join(tmp, 'config.toml'), 'utf8'), 'model = "gpt-work"\n');
  } finally {
    await fs.rm(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
