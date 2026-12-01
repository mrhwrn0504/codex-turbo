#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getCodexHome } from './optimizer.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(PLUGIN_ROOT, '..', '..');

function runCodex(args) {
  const res = spawnSync('codex', args, { encoding: 'utf8', windowsHide: true });
  return { code: res.status ?? 1, stdout: res.stdout || '', stderr: res.stderr || '' };
}

async function installDirect(codexHome) {
  const mcpEntry = path.join(PLUGIN_ROOT, 'mcp', 'server.mjs').replace(/\\/g, '/');
  const addRes = runCodex(['mcp', 'add', 'codex_turbo', '--', 'node', mcpEntry]);
  if (addRes.code !== 0) {
    const cfgPath = path.join(codexHome, 'config.toml');
    let raw = '';
    try { raw = await fs.readFile(cfgPath, 'utf8'); } catch {}
    if (!/^\[mcp_servers\.codex_turbo\]/m.test(raw)) {
      const block = `\n[mcp_servers.codex_turbo]\ncommand = "node"\nargs = ["${mcpEntry}"]\nstartup_timeout_sec = 15\ntool_timeout_sec = 150\n`;
      await fs.mkdir(codexHome, { recursive: true });
      await fs.writeFile(cfgPath, `${raw.trimEnd()}\n${block}`, 'utf8');
    }
  }
  for (const skill of ['turbo-workflow', 'runtime-optimizer']) {
    const src = path.join(PLUGIN_ROOT, 'skills', skill);
    const dest = path.join(codexHome, 'skills', skill);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.cp(src, dest, { recursive: true, force: true });
  }
  console.log('Installed codex_turbo MCP and skills into', codexHome);
}

async function main() {
  const cmd = process.argv[2] || 'install';
  const codexHome = getCodexHome();

  if (cmd === 'install') {
    const mp = runCodex(['plugin', 'marketplace', 'add', REPO_ROOT]);
    if (mp.code === 0) {
      const add = runCodex(['plugin', 'add', 'codex-turbo@codex-turbo']);
      if (add.code === 0) {
        console.log('Installed codex-turbo via native Codex plugin marketplace.');
        return;
      }
    }
    await installDirect(codexHome);
  } else if (cmd === 'uninstall') {
    runCodex(['plugin', 'remove', 'codex-turbo']);
    runCodex(['mcp', 'remove', 'codex_turbo']);
    console.log('Removed codex-turbo plugin / MCP registration.');
  } else {
    console.log('Usage: node install.mjs <install|uninstall>');
  }
}

void main();
