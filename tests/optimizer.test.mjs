import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { patchConfigToml, scanCleanupCandidates } from '../plugins/codex-turbo/scripts/optimizer.mjs';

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
    await fs.rm(tmp, { recursive: true, force: true });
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
  ].join('\n');

  const out = patchConfigToml(input, { slimPlugins: true });
  assert.match(out, /^model_reasoning_effort = "medium"$/m);
  assert.match(out, /^memories = true$/m);
  assert.match(out, /\[profiles\.deep\]/);
  assert.match(out, /\[profiles\.fast\]/);
  assert.match(out, /\[plugins\."chrome@openai-bundled"\]\nenabled = false/);
  assert.match(out, /\[plugins\."browser@openai-bundled"\]\nenabled = true/);
});
