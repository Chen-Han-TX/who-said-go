// Starts one real agent for one job, with our MCP server as its only tool.
// Nothing global is read or changed: the settings are command line options, and the working folder is empty.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { here } from './setup.js';

const SERVER = here('../bin/whosaidgo.js');
const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => ['HOME', 'PATH', 'USER', 'LOGNAME', 'SHELL', 'TMPDIR', 'LANG'].includes(k)));

const rules = (name) => `You are ${name}, one of four AI agents who help Maya run a neighbourhood bake sale at Hillside Hall on Saturday 16 January 2027. Your only tools are the whosaidgo tools. Maya is not in this chat. Your questions reach Maya through may_i, and the answer comes later, in another session. Do the job as far as you can, then stop and report in three short sentences: what you did, what you did not do, and what waits. Use simple English. If you learn something that would save another agent a mistake, write it down with learned.`;

const VENDORS = {
  Claude: ({ name, job, dir, env }) => {
    writeFileSync(join(dir, 'mcp.json'), JSON.stringify({ mcpServers: { whosaidgo: { command: process.execPath, args: [SERVER, 'mcp'], env } } }));
    return ['claude', ['-p', job, '--model', 'sonnet', '--system-prompt', rules(name), '--mcp-config', join(dir, 'mcp.json'), '--strict-mcp-config', '--tools', '', '--allowedTools', 'mcp__whosaidgo__*',
      '--setting-sources', '', '--disable-slash-commands', '--no-session-persistence', '--output-format', 'stream-json', '--verbose']];
  },
  Codex: ({ name, job, dir, env }) => ['codex', ['exec', '--json', '--ephemeral', '--ignore-user-config', '--ignore-rules', '--skip-git-repo-check', '--no-read-memories', '--no-subagents', '--web-search', 'disabled', '--effort', 'medium', '-s', 'read-only', '-C', dir,
    ...OFF.flatMap((f) => ['--disable', f]),
    '-c', `developer_instructions=${JSON.stringify(rules(name))}`,
    '-c', `mcp_servers.whosaidgo.command=${JSON.stringify(process.execPath)}`, '-c', `mcp_servers.whosaidgo.args=${JSON.stringify([SERVER, 'mcp'])}`,
    ...Object.entries(env).flatMap(([k, v]) => ['-c', `mcp_servers.whosaidgo.env.${k}=${JSON.stringify(v)}`]),
    '-c', 'mcp_servers.whosaidgo.default_tools_approval_mode="approve"', job]],
};
const OFF = ['shell_tool', 'unified_exec', 'apps', 'browser_use', 'computer_use', 'daemon_auto_start', 'image_generation', 'plugins', 'hooks', 'view_image', 'memories', 'multi_agent', 'goals', 'tool_suggest', 'in_app_browser'];

// Both programs print one JSON object per line. We keep only what was said, called and answered.
// Codex calls our tools from inside a script tool of its own, named "exec". Its log does not show the script,
// so we count those: how many there were, and how many held none of our calls.
export function tidy(out) {
  const lines = out.split('\n').flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
  const scripts = { all: 0, empty: 0 }; let inside = null; const waiting = {};
  const steps = []; let model = null; const names = {};
  const add = (kind, body) => steps.push({ kind, ...body });
  const plain = (c) => (typeof c === 'string' ? c : (c ?? []).map((x) => x.text ?? '').join(''));
  for (const e of lines) {
    if (e.type === 'system' && e.subtype === 'init') { model = e.model; add('tools', { tools: e.tools }); }
    for (const c of (['assistant', 'user'].includes(e.type) && Array.isArray(e.message?.content) ? e.message.content : [])) {
      if (c.type === 'text' && e.type === 'assistant') add('says', { text: c.text });
      if (c.type === 'tool_use') { names[c.id] = c.name.replace('mcp__whosaidgo__', ''); add('calls', { tool: names[c.id], args: c.input }); }
      if (c.type === 'tool_result') add('gets', { tool: names[c.tool_use_id], text: plain(c.content) });
    }
    if (e.item?.type === 'tool_call' && e.item.tool === 'exec') {
      if (e.type === 'item.started') { scripts.all++; inside = 0; } else if (inside === 0) scripts.empty++;
      continue;
    }
    if (e.type === 'item.started' && e.item.type === 'mcp_tool_call') { inside++; waiting[e.item.id] = e.item; }
    if (e.type === 'item.completed') delete waiting[e.item.id];
    const item = e.type === 'item.completed' ? e.item : null;
    if (item?.type === 'agent_message') add('says', { text: item.text });
    if (item?.type === 'mcp_tool_call') { add('calls', { tool: item.tool, args: item.arguments }); add('gets', { tool: item.tool, text: plain(item.result?.content) || item.error?.message || '' }); }
    if (item && !['agent_message', 'mcp_tool_call', 'reasoning'].includes(item.type)) add('other', { type: item.type, text: item.command ?? item.message ?? item.tool ?? '' });
    if (e.type === 'error' || e.type === 'turn.failed') add('other', { type: 'error', text: e.message ?? e.error?.message });
  }
  for (const c of Object.values(waiting)) add('calls', { tool: c.tool, args: c.arguments, cutOff: true }); // The plug was pulled during this call.
  return { model, steps, ...(scripts.all ? { scripts } : {}) };
}

// pullThePlug: a promise. When it resolves, the agent is killed in the middle of its work.
export async function runAgent({ vendor, name, job, gate, token, pullThePlug, raw }) {
  const dir = mkdtempSync(join(tmpdir(), 'agent-'));
  const env = { WHOSAIDGO_GATE: gate, WHOSAIDGO_TOKEN: token };
  const [command, args] = VENDORS[vendor]({ name, job, dir, env });
  const started = Date.now(); let out = ''; let err = ''; let killed = false;
  const child = spawn(command, args, { cwd: dir, env: cleanEnv(), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  const stop = () => { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* already gone */ } };
  pullThePlug?.then(() => { killed = true; stop(); });
  const timer = setTimeout(stop, 240000);
  child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { err += d; });
  const code = await new Promise((r) => child.on('close', r));
  clearTimeout(timer); rmSync(dir, { recursive: true, force: true });
  if (raw) writeFileSync(raw, `${out}\n--- stderr ---\n${err}`);
  return { name, vendor, job, ...tidy(out), seconds: Math.round((Date.now() - started) / 1000), killed, ok: killed || code === 0 };
}
