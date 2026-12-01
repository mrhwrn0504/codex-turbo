import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { capOutput } from './utils.mjs';

/** Reference OpenAI API pricing in USD per 1M tokens (unpriced models show '-' instead of guessing). */
export const DEFAULT_REFERENCE_RATES = [
  { match: /^gpt-5(?:-codex)?/i, model: 'gpt-5', input: 1.25, cached: 0.125, output: 10.0 },
  { match: /^o3(?:-|$)/i, model: 'o3', input: 2.0, cached: 0.5, output: 8.0 },
  { match: /^o4-mini/i, model: 'o4-mini', input: 1.1, cached: 0.275, output: 4.4 },
];

export function resolveReferenceRate(modelName, customRates = []) {
  const key = String(modelName || '').trim();
  if (!key) return null;
  for (const r of customRates) {
    if (r.model && key.toLowerCase().startsWith(String(r.model).toLowerCase())) return r;
  }
  return DEFAULT_REFERENCE_RATES.find(r => r.match.test(key)) || null;
}

export function estimateApiCostUsd({ model, inputTokens, cachedInputTokens, outputTokens }, customRates = []) {
  const rate = resolveReferenceRate(model, customRates);
  if (!rate) return null;
  const fresh = Math.max(0, (inputTokens || 0) - (cachedInputTokens || 0));
  return (fresh * rate.input + (cachedInputTokens || 0) * rate.cached + (outputTokens || 0) * rate.output) / 1e6;
}

export function formatCompactTokens(n) {
  const num = Number(n) || 0;
  if (num >= 1e9) return `${(num / 1e9).toFixed(2)}B`;
  if (num >= 1e6) return `${(num / 1e6).toFixed(2)}M`;
  if (num >= 1e3) return `${(num / 1e3).toFixed(1)}K`;
  return String(Math.round(num));
}

async function readRolloutLines(filePath) {
  if (filePath.endsWith('.zst')) {
    if (typeof zlib.zstdDecompressSync !== 'function') return [];
    const buf = await fs.readFile(filePath);
    return zlib.zstdDecompressSync(buf).toString('utf8').split(/\r?\n/);
  }
  return (await fs.readFile(filePath, 'utf8')).split(/\r?\n/);
}

/** Parse one Codex session rollout file for cumulative tokens, cache hit rate, context window, and limits. */
export async function parseRolloutTelemetry(filePath) {
  const lines = await readRolloutLines(filePath);
  let sessionId = path.basename(filePath);
  let model = '';
  let cwd = '';
  let lastTimestamp = '';
  let totalUsage = null;
  let lastUsage = null;
  let contextWindow = 0;
  let rateLimits = null;
  let tokenEvents = 0;
  let zeroCacheEvents = 0;

  for (const line of lines) {
    if (!line) continue;
    if (!line.includes('token_count') && !line.includes('session_meta') && !line.includes('turn_context')) continue;
    let ev;
    try { ev = JSON.parse(line); } catch { continue; }
    if (ev.timestamp) lastTimestamp = ev.timestamp;

    if (ev.type === 'session_meta' && ev.payload) {
      sessionId = ev.payload.session_id || ev.payload.id || sessionId;
      cwd = ev.payload.cwd || cwd;
    } else if (ev.type === 'turn_context' && ev.payload) {
      if (ev.payload.model) model = ev.payload.model;
      if (ev.payload.cwd) cwd = ev.payload.cwd;
    } else if (ev.type === 'event_msg' && ev.payload?.type === 'token_count') {
      const info = ev.payload.info || {};
      if (info.total_token_usage) totalUsage = info.total_token_usage;
      if (info.last_token_usage) {
        lastUsage = info.last_token_usage;
        tokenEvents++;
        if ((lastUsage.input_tokens || 0) > 4000 && (lastUsage.cached_input_tokens || 0) === 0) {
          zeroCacheEvents++;
        }
      }
      if (info.model_context_window) contextWindow = info.model_context_window;
      if (ev.payload.rate_limits) rateLimits = ev.payload.rate_limits;
    }
  }

  if (!totalUsage) return null;
  const inputTokens = Number(totalUsage.input_tokens) || 0;
  const cachedTokens = Number(totalUsage.cached_input_tokens) || 0;
  const outputTokens = Number(totalUsage.output_tokens) || 0;
  const reasoningTokens = Number(totalUsage.reasoning_output_tokens) || 0;
  const totalTokens = Number(totalUsage.total_tokens) || (inputTokens + outputTokens);
  const lastCtxUsed = Number(lastUsage?.input_tokens) || 0;
  const contextPercent = contextWindow > 0 ? Number(((lastCtxUsed / contextWindow) * 100).toFixed(1)) : null;

  return {
    sessionId,
    file: filePath,
    model: model || 'unknown',
    cwd,
    lastTimestamp,
    inputTokens,
    cachedTokens,
    freshInputTokens: Math.max(0, inputTokens - cachedTokens),
    outputTokens,
    reasoningTokens,
    totalTokens,
    cacheHitPercent: inputTokens > 0 ? Number(((cachedTokens / inputTokens) * 100).toFixed(1)) : 0,
    lastContextTokens: lastCtxUsed,
    contextWindow,
    contextPercent,
    tokenEvents,
    zeroCacheEvents,
    rateLimits,
  };
}

async function listSessionFiles(sessionsDir, { days = 7, maxFiles = 30 } = {}) {
  const cutoff = days > 0 ? Date.now() - days * 86400_000 : 0;
  const found = [];
  const walk = async dir => {
    let entries;
    try { entries = await fs.readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) await walk(full);
      else if (e.isFile() && (e.name.endsWith('.jsonl') || e.name.endsWith('.jsonl.zst'))) {
        try {
          const st = await fs.stat(full);
          if (st.mtimeMs >= cutoff && st.size <= 150 * 1024 * 1024) {
            found.push({ path: full, mtimeMs: st.mtimeMs });
          }
        } catch {}
      }
    }
  };
  await walk(sessionsDir);
  found.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return found.slice(0, maxFiles).map(f => f.path);
}

/** Collect token, cache hit rate, context window, and API reference cost summary across Codex sessions. */
export async function collectUsageSummary({
  codexHome = process.env.CODEX_HOME || path.join(os.homedir(), '.codex'),
  days = 7,
  recent = 15,
  currency = 'USD',
  cnyRate = 7.25,
} = {}) {
  const home = path.resolve(codexHome);
  let customRates = [];
  try {
    const raw = JSON.parse(await fs.readFile(path.join(home, 'codex-turbo-pricing.json'), 'utf8'));
    if (Array.isArray(raw)) customRates = raw;
  } catch {}

  const files = await listSessionFiles(path.join(home, 'sessions'), { days, maxFiles: Math.min(50, Math.max(1, Number(recent) || 15)) });
  const sessions = [];
  for (const f of files) {
    try {
      const parsed = await parseRolloutTelemetry(f);
      if (parsed) sessions.push(parsed);
    } catch {}
  }

  const byModel = new Map();
  let totalInput = 0, totalCached = 0, totalOutput = 0, totalReasoning = 0, totalTokens = 0, totalCostUsd = 0, hasUnpriced = false;

  for (const s of sessions) {
    totalInput += s.inputTokens;
    totalCached += s.cachedTokens;
    totalOutput += s.outputTokens;
    totalReasoning += s.reasoningTokens;
    totalTokens += s.totalTokens;
    const cost = estimateApiCostUsd({ model: s.model, inputTokens: s.inputTokens, cachedInputTokens: s.cachedTokens, outputTokens: s.outputTokens }, customRates);
    s.referenceCostUsd = cost;
    if (cost == null) hasUnpriced = true;
    else totalCostUsd += cost;

    const prev = byModel.get(s.model) || { model: s.model, sessions: 0, inputTokens: 0, cachedTokens: 0, outputTokens: 0, totalTokens: 0, costUsd: 0, unpriced: false };
    prev.sessions++;
    prev.inputTokens += s.inputTokens;
    prev.cachedTokens += s.cachedTokens;
    prev.outputTokens += s.outputTokens;
    prev.totalTokens += s.totalTokens;
    if (cost == null) prev.unpriced = true;
    else prev.costUsd += cost;
    byModel.set(s.model, prev);
  }

  const mult = String(currency).toUpperCase() === 'CNY' ? (Number(cnyRate) || 7.25) : 1;
  const symbol = String(currency).toUpperCase() === 'CNY' ? '¥' : '$';
  const latest = sessions[0] || null;

  return {
    windowDays: days,
    sessionCount: sessions.length,
    totals: {
      inputTokens: totalInput,
      cachedTokens: totalCached,
      freshInputTokens: Math.max(0, totalInput - totalCached),
      cacheHitPercent: totalInput > 0 ? Number(((totalCached / totalInput) * 100).toFixed(1)) : 0,
      outputTokens: totalOutput,
      reasoningTokens: totalReasoning,
      totalTokens,
      referenceCost: hasUnpriced && totalCostUsd === 0 ? null : `${symbol}${(totalCostUsd * mult).toFixed(3)}${hasUnpriced ? '+' : ''}`,
    },
    latestContext: latest ? {
      sessionId: latest.sessionId,
      model: latest.model,
      usedTokens: latest.lastContextTokens,
      contextWindow: latest.contextWindow,
      usedPercent: latest.contextPercent,
      rateLimits: latest.rateLimits ? {
        primary5hPercent: latest.rateLimits.primary?.used_percent ?? null,
        weeklyPercent: latest.rateLimits.secondary?.used_percent ?? null,
      } : null,
    } : null,
    models: [...byModel.values()].map(m => ({
      model: m.model,
      sessions: m.sessions,
      totalTokens: m.totalTokens,
      cacheHitPercent: m.inputTokens > 0 ? Number(((m.cachedTokens / m.inputTokens) * 100).toFixed(1)) : 0,
      referenceCost: m.unpriced ? 'unpriced (add codex-turbo-pricing.json)' : `${symbol}${(m.costUsd * mult).toFixed(3)}`,
    })),
    sessions: sessions.slice(0, 8).map(s => ({
      sessionId: s.sessionId.slice(0, 12),
      model: s.model,
      totalTokens: formatCompactTokens(s.totalTokens),
      cacheHit: `${s.cacheHitPercent}%`,
      context: s.contextWindow ? `${formatCompactTokens(s.lastContextTokens)}/${formatCompactTokens(s.contextWindow)} (${s.contextPercent}%)` : '-',
      zeroCacheEvents: s.zeroCacheEvents,
    })),
  };
}

/** Format usage summary cleanly for the MCP tool (`<=8.8 KB`). */
export async function usageStats(args = {}) {
  const summary = await collectUsageSummary(args);
  const t = summary.totals;
  const lines = [
    `Codex Usage Summary (last ${summary.windowDays}d, ${summary.sessionCount} sessions)`,
    `- Total Tokens : ${formatCompactTokens(t.totalTokens)} (Fresh Input: ${formatCompactTokens(t.freshInputTokens)}, Cached: ${formatCompactTokens(t.cachedTokens)}, Output: ${formatCompactTokens(t.outputTokens)}, Reasoning: ${formatCompactTokens(t.reasoningTokens)})`,
    `- Cache Hit    : ${t.cacheHitPercent}%`,
    `- Ref API Cost : ${t.referenceCost ?? 'unpriced (add ~/.codex/codex-turbo-pricing.json for custom models)'}`,
  ];
  if (summary.latestContext) {
    const c = summary.latestContext;
    lines.push(`- Latest Ctx   : ${formatCompactTokens(c.usedTokens)} / ${formatCompactTokens(c.contextWindow)} (${c.usedPercent ?? '?'}%) [${c.model}]`);
    if (c.rateLimits) {
      lines.push(`- Quota Limits : 5h=${c.rateLimits.primary5hPercent ?? '?'}% | Weekly=${c.rateLimits.weeklyPercent ?? '?'}%`);
    }
  }
  if (summary.models.length) {
    lines.push('\nBy Model:');
    for (const m of summary.models) {
      lines.push(`- ${m.model}: ${m.sessions} sessions, ${formatCompactTokens(m.totalTokens)} tok, cache ${m.cacheHitPercent}%, cost ${m.referenceCost}`);
    }
  }
  if (summary.sessions.length) {
    lines.push('\nRecent Sessions:');
    for (const s of summary.sessions) {
      lines.push(`- ${s.sessionId} [${s.model}] ${s.totalTokens} | cache ${s.cacheHit} (0-cache turns: ${s.zeroCacheEvents}) | ctx ${s.context}`);
    }
  }
  return capOutput(lines.join('\n'));
}
