#!/usr/bin/env node
import { createInterface } from 'node:readline';
import { runChecks } from './checks.mjs';
import { applyEdits } from './edits.mjs';
import { recallHistory } from './memory.mjs';
import { quickOutline, readSlices } from './outline.mjs';
import { batchSearch } from './search.mjs';
import { projectSnapshot, diffSummary } from './snapshot.mjs';
import { usageStats } from './telemetry.mjs';

const SERVER_INFO = { name: 'codex-turbo', version: '0.4.1' };
const PROTOCOL_VERSION = '2024-11-05';

const TOOLS = [
  {
    name: 'batch_search',
    description: 'Run up to 20 text, regex, glob, fuzzy, or read-only git queries concurrently with <=8.8KB UTF-8 output.',
    inputSchema: {
      type: 'object',
      properties: {
        cwd: { type: 'string', description: 'Absolute workspace directory.' },
        queries: {
          type: 'array',
          minItems: 1,
          maxItems: 20,
          items: {
            type: 'object',
            properties: {
              type: { type: 'string', enum: ['text', 'regex', 'glob', 'fuzzy', 'git'] },
              pattern: { type: 'string' },
              path: { type: 'string' },
              glob: { type: 'string' },
              fileType: { type: 'string' },
              outputMode: { type: 'string', enum: ['content', 'files_with_matches', 'count'] },
              caseSensitive: { type: 'boolean' },
              contextLines: { type: 'integer', minimum: 0, maximum: 10 },
              maxResults: { type: 'integer', minimum: 1, maximum: 200 },
            },
            required: ['type', 'pattern'],
          },
        },
        maxChars: { type: 'integer', minimum: 500, maximum: 8800 },
      },
      required: ['queries'],
    },
  },
  {
    name: 'quick_outline',
    description: 'Extract compact symbol and section line numbers across up to 40 files before reading full contents.',
    inputSchema: {
      type: 'object',
      properties: {
        cwd: { type: 'string' },
        paths: { type: 'array', minItems: 1, maxItems: 40, items: { type: 'string' } },
        maxChars: { type: 'integer', minimum: 500, maximum: 8800 },
      },
      required: ['paths'],
    },
  },
  {
    name: 'read_slices',
    description: 'Read multiple targeted 1-based line ranges across files in one call.',
    inputSchema: {
      type: 'object',
      properties: {
        cwd: { type: 'string' },
        outlines: { type: 'array', maxItems: 40, items: { type: 'string' } },
        lineRanges: { type: 'array', maxItems: 30, items: { type: 'string', description: 'Format: path:start-end,s2-e2' } },
        slices: {
          type: 'array',
          maxItems: 30,
          items: {
            type: 'object',
            properties: {
              path: { type: 'string' },
              ranges: { type: 'array', items: { type: 'array', items: { type: 'integer' } } },
            },
            required: ['path', 'ranges'],
          },
        },
        maxChars: { type: 'integer', minimum: 500, maximum: 8800 },
      },
    },
  },
  {
    name: 'apply_edits',
    description: 'Apply atomic or best-effort multi-file edits/creations and optionally run an inline verification command.',
    inputSchema: {
      type: 'object',
      properties: {
        cwd: { type: 'string' },
        edits: {
          type: 'array',
          minItems: 1,
          maxItems: 50,
          items: {
            type: 'object',
            properties: {
              path: { type: 'string' },
              create: { type: 'string' },
              overwrite: { type: 'boolean' },
              hunks: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    target: { type: 'string' },
                    replacement: { type: 'string' },
                    startLine: { type: 'integer' },
                    endLine: { type: 'integer' },
                    replaceAll: { type: 'boolean' },
                  },
                  required: ['target', 'replacement'],
                },
              },
            },
            required: ['path'],
          },
        },
        dryRun: { type: 'boolean' },
        bestEffort: { type: 'boolean' },
        diff: { type: 'boolean' },
        verify: { type: 'string' },
        verifyTimeoutSec: { type: 'integer' },
        maxVerifyChars: { type: 'integer' },
      },
      required: ['edits'],
    },
  },
  {
    name: 'run_checks',
    description: 'Run up to 12 independent non-interactive build/test/lint commands concurrently with folded logs.',
    inputSchema: {
      type: 'object',
      properties: {
        cwd: { type: 'string' },
        commands: {
          type: 'array',
          minItems: 1,
          maxItems: 12,
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              command: { type: 'string' },
              cwd: { type: 'string' },
              timeoutSec: { type: 'integer' },
            },
            required: ['command'],
          },
        },
        concurrency: { type: 'integer', minimum: 1, maximum: 8 },
        timeoutSec: { type: 'integer' },
        successPreview: { type: 'boolean', default: true, description: 'Set false to hide successful compact output.' },
        outputMode: { type: 'string', enum: ['compact', 'full'], description: 'Compact puts failures first. Both modes fold long logs.' },
        maxChars: { type: 'integer', minimum: 500, maximum: 8800 },
      },
      required: ['commands'],
    },
  },
  {
    name: 'usage_stats',
    description: 'Inspect cumulative tokens, prompt cache hit rate, context window usage, quota limits, and reference API cost from local Codex sessions.',
    inputSchema: {
      type: 'object',
      properties: {
        days: { type: 'integer', minimum: 1, maximum: 365 },
        recent: { type: 'integer', minimum: 1, maximum: 50 },
        currency: { type: 'string', enum: ['USD', 'CNY'] },
      },
    },
  },
  {
    name: 'project_snapshot',
    description: 'Return a compact 2-level directory tree, git branch/status, and detected project scripts in one call to avoid cold-start exploration.',
    inputSchema: {
      type: 'object',
      properties: {
        cwd: { type: 'string', description: 'Absolute workspace directory.' },
        maxChars: { type: 'integer', minimum: 500, maximum: 8800 },
      },
    },
  },
  {
    name: 'diff_summary',
    description: 'Summarize git working-tree status, staged/unstaged diff stats, and recent commits in one call for fast code review.',
    inputSchema: {
      type: 'object',
      properties: {
        cwd: { type: 'string', description: 'Absolute workspace directory.' },
        base: { type: 'string', description: 'Optional git base ref/branch to compare against.' },
        maxChars: { type: 'integer', minimum: 500, maximum: 8800 },
      },
    },
  },
  {
    name: 'recall_history',
    description: 'Search recent local Codex session transcripts and spilled tool logs by keyword with zero external database (<=8.8KB).',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search keyword(s) to recall past decisions, fixes, or spilled log lines.' },
        days: { type: 'integer', minimum: 1, maximum: 90, default: 14 },
        maxSessions: { type: 'integer', minimum: 1, maximum: 60, default: 60, description: 'Most recent session files to scan. Start with 5 for recent context.' },
        includeSpills: { type: 'boolean', default: true },
        maxResults: { type: 'integer', minimum: 1, maximum: 25, default: 10 },
        maxChars: { type: 'integer', minimum: 500, maximum: 8800 },
      },
      required: ['query'],
    },
  },
];

const HANDLERS = {
  batch_search: batchSearch,
  quick_outline: quickOutline,
  read_slices: readSlices,
  apply_edits: applyEdits,
  run_checks: runChecks,
  usage_stats: usageStats,
  project_snapshot: projectSnapshot,
  diff_summary: diffSummary,
  recall_history: recallHistory,
};

function send(msg) {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}

async function handleRequest(msg) {
  const { id, method, params } = msg;
  if (method === 'notifications/initialized' || id === undefined) return;
  try {
    if (method === 'initialize') {
      send({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: params?.protocolVersion || PROTOCOL_VERSION,
          capabilities: { tools: {} },
          serverInfo: SERVER_INFO,
        },
      });
    } else if (method === 'ping') {
      send({ jsonrpc: '2.0', id, result: {} });
    } else if (method === 'tools/list') {
      send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
    } else if (method === 'tools/call') {
      const fn = HANDLERS[params?.name];
      if (!fn) {
        send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Unknown tool: ${params?.name}` } });
        return;
      }
      const text = await fn(params?.arguments || {});
      send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text }] } });
    } else {
      send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } });
    }
  } catch (err) {
    if (method === 'tools/call') {
      send({ jsonrpc: '2.0', id, result: { isError: true, content: [{ type: 'text', text: err.message }] } });
    } else {
      send({ jsonrpc: '2.0', id, error: { code: -32000, message: err.message } });
    }
  }
}

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', line => {
  const trimmed = line.trim();
  if (!trimmed) return;
  try {
    const parsed = JSON.parse(trimmed);
    void handleRequest(parsed);
  } catch (err) {
    send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: err.message } });
  }
});
