import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { collectUsageSummary, estimateApiCostUsd, usageStats } from '../plugins/codex-turbo/mcp/telemetry.mjs';

test('collectUsageSummary and usageStats calculate tokens, cache hit rate, context window, and API cost', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-turbo-tel-'));
  try {
    const sessDir = path.join(tmp, 'sessions', '2026', '12', '01');
    await fs.mkdir(sessDir, { recursive: true });
    const lines = [
      JSON.stringify({ timestamp: '2026-12-01T07:00:00Z', type: 'session_meta', payload: { session_id: 'sess-1234567890', cwd: tmp } }),
      JSON.stringify({ timestamp: '2026-12-01T07:00:01Z', type: 'turn_context', payload: { model: 'gpt-5-codex', cwd: tmp } }),
      JSON.stringify({
        timestamp: '2026-12-01T07:00:10Z',
        type: 'event_msg',
        payload: {
          type: 'token_count',
          info: {
            total_token_usage: { input_tokens: 1000000, cached_input_tokens: 800000, output_tokens: 100000, reasoning_output_tokens: 60000, total_tokens: 1100000 },
            last_token_usage: { input_tokens: 129200, cached_input_tokens: 100000, output_tokens: 2000, reasoning_output_tokens: 1200, total_tokens: 131200 },
            model_context_window: 258400,
          },
          rate_limits: { primary: { used_percent: 35 }, secondary: { used_percent: 12 } },
        },
      }),
    ].join('\n');
    await fs.writeFile(path.join(sessDir, 'rollout-demo.jsonl'), lines, 'utf8');

    const cost = estimateApiCostUsd({ model: 'gpt-5-codex', inputTokens: 1000000, cachedInputTokens: 800000, outputTokens: 100000 });
    assert.ok(Math.abs(cost - 1.35) < 1e-6);

    const summary = await collectUsageSummary({ codexHome: tmp, days: 7, currency: 'USD' });
    assert.equal(summary.sessionCount, 1);
    assert.equal(summary.totals.cacheHitPercent, 80);
    assert.equal(summary.latestContext.usedPercent, 50);
    assert.equal(summary.latestContext.rateLimits.primary5hPercent, 35);
    assert.equal(summary.totals.referenceCost, '$1.350');

    const text = await usageStats({ codexHome: tmp, days: 7, currency: 'CNY' });
    assert.match(text, /Cache Hit\s*: 80%/);
    assert.match(text, /Latest Ctx\s*: 129\.2K \/ 258\.4K \(50%\)/);
    assert.match(text, /Quota Limits : 5h=35% \| Weekly=12%/);
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});
