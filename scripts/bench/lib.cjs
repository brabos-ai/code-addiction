'use strict';

/**
 * lib.cjs — the pure parts of the benchmark: no process is started and nothing is written here,
 * so scripts/tests/bench.test.cjs can cover them without a provider or credit.
 * bench.cjs owns every side effect.
 */

const FLOWS = {
  standard: ['add-new', 'add-plan', 'add-build'],
  lean: ['add-new', 'add-build'],
  hotfix: ['add-hotfix'],
  full: ['add-new', 'add-plan', 'add-build', 'add-review', 'add-done'],
};

/** Commands the benchmark never runs unless the flow explicitly includes them. */
const NEVER = new Set(['add-done', 'add-pull-request']);

const LOCAL_MERGE_DECLINE = 'No — do not push and do not open a PR. Record local merge (declined) and finish this command.';
const LOCAL_MERGE_CHOOSE = 'Merge locally — do not open a PR.';

const PROVIDERS = {
  // In a -p run the end of a turn is the end of the run, so nothing may move to the background.
  claude: { bin: 'claude', installKey: 'claude', resumeFlag: '--resume', sessionField: 'session_id', env: { CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: '1' } },
  antigrav: { bin: 'agy', installKey: 'antigrav', resumeFlag: '--conversation', sessionField: 'conversation_id', env: {} },
};

const PUBLISH_QUESTION = /\b(publish|push|pull request|open (?:a |the )?pr)\b/i;

/**
 * The directories and single files release.yml zips, read from the workflow itself so the
 * benchmark installs exactly what a release ships.
 * @returns {{dirs: string[], files: string[]}} paths relative to framwork/
 */
function parseReleasePackaging(releaseYml) {
  const loop = releaseYml.match(/for subdir in ([^;\n]+); do/);
  if (!loop) throw new Error('release.yml: the packaging loop ("for subdir in ...; do") was not found');
  const dirs = loop[1].trim().split(/\s+/);
  const files = [...releaseYml.matchAll(/\[ -f "framwork\/([^"]+)" \] && FILES=/g)].map((m) => m[1]);
  return { dirs, files };
}

function flowCommands(flow) {
  const commands = FLOWS[flow];
  if (!commands) throw new Error(`Unknown flow "${flow}". Use one of: ${Object.keys(FLOWS).join(', ')}`);
  return commands;
}

function firstPrompt(flow, taskPrompt) {
  return `/${flowCommands(flow)[0]} ${taskPrompt}`;
}

/** A feature or hotfix id such as 0007F or 0003H, from free text. */
function findWorkId(...texts) {
  for (const t of texts) {
    const m = typeof t === 'string' && t.match(/\b\d{4}[A-Z]\b/);
    if (m) return m[0];
  }
  return null;
}

/** The command named at the start of a next_step line, without the slash. */
function commandOf(line) {
  const m = typeof line === 'string' && line.trim().match(/^\/(add-[a-z-]+)\b/);
  return m ? m[1] : null;
}

/**
 * Decide what the benchmark sends next, after one call returned.
 * @param {object} p
 * @param {string} p.flow
 * @param {number} p.stageIndex  index in flowCommands(flow) of the command this call ran
 * @param {object|null} p.result structured_output of the call
 * @param {number} p.answers     answers already sent in this command's session
 * @param {number} p.maxAnswers
 * @returns {{kind: 'answer', prompt: string} | {kind: 'command', prompt: string, stageIndex: number} | {kind: 'end', outcome: string}}
 */
function nextAction({ flow, stageIndex, result, answers, maxAnswers }) {
  const commands = flowCommands(flow);
  if (!result || typeof result.status !== 'string') return { kind: 'end', outcome: 'no-result' };
  const last = stageIndex === commands.length - 1;

  if (result.status === 'needs-approval') {
    const question = `${result.reason || ''}\n${result.next_step || ''}`;
    if (last && commands[stageIndex] !== 'add-done' && PUBLISH_QUESTION.test(question)) return { kind: 'end', outcome: 'reached-publish' };
    if (answers >= maxAnswers) return { kind: 'end', outcome: 'too-many-questions' };
    if (!last && commands.includes('add-done') && PUBLISH_QUESTION.test(question)) {
      return { kind: 'answer', prompt: LOCAL_MERGE_DECLINE };
    }
    if (commands[stageIndex] === 'add-done' && PUBLISH_QUESTION.test(question)) {
      return { kind: 'answer', prompt: LOCAL_MERGE_CHOOSE };
    }
    return { kind: 'answer', prompt: 'recommended' };
  }
  if (result.status !== 'done') return { kind: 'end', outcome: result.status };
  if (last) return { kind: 'end', outcome: 'done' };

  const expected = commands[stageIndex + 1];
  const named = commandOf(result.next_step);
  if (named && NEVER.has(named) && !commands.includes(named)) return { kind: 'end', outcome: 'done' };
  if (named === expected) return { kind: 'command', prompt: result.next_step.trim().split('\n')[0], stageIndex: stageIndex + 1 };
  const id = findWorkId(result.next_step, result.branch, result.reason);
  if (!id) return { kind: 'end', outcome: 'no-work-id' };
  return { kind: 'command', prompt: `/${expected} ${id}`, stageIndex: stageIndex + 1 };
}

function num(v) {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/** The numbers one call reports. A provider that does not report a field gets null for it. */
function envelopeMetrics(provider, envelope) {
  const p = PROVIDERS[provider];
  const usage = (envelope && envelope.usage) || {};
  return {
    session: (envelope && envelope[p.sessionField]) || null,
    cost_usd: num(envelope && envelope.total_cost_usd),
    turns: num(envelope && envelope.num_turns),
    duration_ms: num(envelope && envelope.duration_ms),
    input_tokens: num(usage.input_tokens),
    cache_read_tokens: num(usage.cache_read_input_tokens),
    cache_write_tokens: num(usage.cache_creation_input_tokens),
    output_tokens: num(usage.output_tokens),
    result: (envelope && envelope.structured_output) || null,
    denied: deniedCalls(envelope),
  };
}

const clip = (v, n) => {
  const t = String(v === undefined || v === null ? '' : v).replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n)}...` : t;
};

/** The calls the provider refused for lack of permission (Claude Code's permission_denials), short. */
function deniedCalls(envelope) {
  const list = envelope && Array.isArray(envelope.permission_denials) ? envelope.permission_denials : [];
  return list.map((d) => {
    const input = (d && d.tool_input) || {};
    return `${(d && d.tool_name) || '?'}: ${clip(input.command || input.file_path || JSON.stringify(input), 160)}`;
  });
}

/**
 * Every Bash call in a Claude Code transcript, in order, with whether it failed and the start of its
 * output. `entries` are the transcript's parsed JSON lines.
 */
function bashTrail(entries) {
  const calls = [];
  const byId = new Map();
  for (const entry of entries) {
    const content = entry && entry.message && entry.message.content;
    if (!Array.isArray(content)) continue;
    for (const c of content) {
      if (c && c.type === 'tool_use' && c.name === 'Bash') {
        const call = { command: String((c.input && c.input.command) || ''), error: null, output: null };
        calls.push(call);
        byId.set(c.id, call);
      } else if (c && c.type === 'tool_result' && byId.has(c.tool_use_id)) {
        const call = byId.get(c.tool_use_id);
        const text = Array.isArray(c.content) ? c.content.map((x) => (x && x.text) || '').join('\n') : c.content;
        call.error = c.is_error === true;
        call.output = clip(text, 400);
      }
    }
  }
  return calls;
}

/** The last text the assistant wrote in a transcript: why a run ended, in the model's words. */
function lastAssistantText(entries) {
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const e = entries[i];
    const content = e && e.type === 'assistant' && e.message && e.message.content;
    if (!Array.isArray(content)) continue;
    const text = content.filter((c) => c && c.type === 'text').map((c) => c.text).join('\n').trim();
    if (text) return text;
  }
  return null;
}

function sumField(steps, key) {
  const values = steps.map((s) => s[key]).filter((v) => v !== null && v !== undefined);
  return values.length ? values.reduce((a, b) => a + b, 0) : null;
}

/**
 * Claude Code reports total_cost_usd per call, and a resumed call reports the session's running
 * total. Count each session once, by its last call.
 */
function totals(steps) {
  const lastBySession = new Map();
  for (const s of steps) lastBySession.set(s.session || `anon-${lastBySession.size}`, s);
  const perSession = [...lastBySession.values()];
  return {
    calls: steps.length,
    sessions: perSession.length,
    cost_usd: sumField(perSession, 'cost_usd'),
    turns: sumField(steps, 'turns'),
    duration_ms: sumField(steps, 'duration_ms'),
    input_tokens: sumField(steps, 'input_tokens'),
    cache_read_tokens: sumField(steps, 'cache_read_tokens'),
    output_tokens: sumField(steps, 'output_tokens'),
  };
}

/**
 * Pass and fail counts from node --test output. The runner forces `--test-reporter=tap`, whose
 * summary lines read `# pass N`; the spec reporter (the default on newer Node, e.g. 26) prints
 * `ℹ pass N`, so both are read in case a reporter flag is lost.
 */
function tapSummary(output) {
  const pick = (key) => {
    const m = String(output).match(new RegExp(`^(?:#|\u2139) ${key} (\\d+)\\s*$`, 'm'));
    return m ? Number(m[1]) : null;
  };
  return { pass: pick('pass'), fail: pick('fail') };
}

/**
 * Arguments for one headless call.
 * @param {object} o
 * @param {'claude'|'antigrav'} o.provider
 * @param {string} o.prompt
 * @param {string|null} o.session   resume this session (answers only)
 * @param {string} o.schemaText     result.schema.json contents (Claude takes the text)
 * @param {string} o.schemaPath     its path (Antigravity takes the path)
 * @param {string|null} o.model
 * @param {number} o.maxTurns
 * @param {number|null} o.maxBudgetUsd
 */
function providerArgs({ provider, prompt, session, schemaText, schemaPath, model, maxTurns, maxBudgetUsd }) {
  if (provider === 'claude') {
    const args = ['-p', prompt, '--output-format', 'json', '--json-schema', schemaText, '--max-turns', String(maxTurns),
      '--permission-mode', 'acceptEdits',
      '--allowedTools', 'Read', 'Glob', 'Grep', 'Edit', 'Write', 'Agent', 'Bash(node:*)', 'Bash(npm:*)', 'Bash(git:*)', 'Bash(npx codeadd:*)',
      'Bash(npx --no-install codeadd:*)', 'mcp__codeadd-docs'];
    if (maxBudgetUsd !== null && maxBudgetUsd !== undefined) args.push('--max-budget-usd', String(maxBudgetUsd));
    if (model) args.push('--model', model);
    if (session) args.push('--resume', session);
    return args;
  }
  if (provider === 'antigrav') {
    const args = ['-p', prompt, '--output-format', 'json', '--json-schema', schemaPath, '--mode', 'accept-edits'];
    if (model) args.push('--model', model);
    if (session) args.push('--conversation', session);
    return args;
  }
  throw new Error(`Unknown provider "${provider}". Use claude or antigrav.`);
}

/** The most calls one flow can make: one per command plus every allowed answer. */
function maxCalls(flow, maxAnswers) {
  return flowCommands(flow).length * (1 + maxAnswers);
}

/**
 * Make `npx codeadd` in the fixture run this checkout's CLI, never a published one: the framework's
 * graph search (`npx codeadd mcp ...`) then reads the candidate's own code. npx runs a command found in
 * the project's `node_modules/.bin` before it looks anywhere else. The shim is kept out of git through
 * `.git/info/exclude`, so the fixture's history stays the project's own.
 * @param {string} project  the fixture's working copy (a git repo)
 * @param {string} cliBin   absolute path of the candidate's `cli/bin/codeadd.js`
 * @returns {string} the shim's path
 */
function installCliShim(project, cliBin) {
  const fs = require('node:fs');
  const path = require('node:path');
  const binDir = path.join(project, 'node_modules', '.bin');
  fs.mkdirSync(binDir, { recursive: true });
  const shim = path.join(binDir, 'codeadd');
  fs.writeFileSync(shim, `#!/bin/sh\nexec "${process.execPath}" "${cliBin}" "$@"\n`, { mode: 0o755 });
  const exclude = path.join(project, '.git', 'info', 'exclude');
  const had = fs.existsSync(exclude) ? fs.readFileSync(exclude, 'utf8') : '';
  if (!/^\/node_modules\/$/m.test(had)) fs.writeFileSync(exclude, `${had}${had && !had.endsWith('\n') ? '\n' : ''}/node_modules/\n`);
  return shim;
}

/**
 * Point the installed `codeadd-docs` MCP server at this checkout's CLI. The installer registers it as
 * `npx -y codeadd@<version> mcp ...`, which fetches a published release, never the candidate. Only
 * `.mcp.json` (Claude Code's file) is rewritten, and only that one entry; a project without it is
 * left alone.
 * @param {string} project
 * @param {string} cliBin  absolute path of the candidate's `cli/bin/codeadd.js`
 * @returns {boolean} whether the entry was rewritten
 */
function pointMcpAtCandidate(project, cliBin) {
  const fs = require('node:fs');
  const path = require('node:path');
  const file = path.join(project, '.mcp.json');
  if (!fs.existsSync(file)) return false;
  const config = JSON.parse(fs.readFileSync(file, 'utf8'));
  const entry = config && config.mcpServers && config.mcpServers['codeadd-docs'];
  if (!entry || !Array.isArray(entry.args)) return false;
  const at = entry.args.indexOf('mcp');
  if (at === -1) return false;
  config.mcpServers['codeadd-docs'] = { ...entry, command: process.execPath, args: [cliBin, ...entry.args.slice(at)] };
  fs.writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`);
  return true;
}

module.exports = {
  installCliShim,
  pointMcpAtCandidate,
  FLOWS,
  NEVER,
  LOCAL_MERGE_DECLINE,
  LOCAL_MERGE_CHOOSE,
  PROVIDERS,
  parseReleasePackaging,
  flowCommands,
  firstPrompt,
  findWorkId,
  commandOf,
  nextAction,
  envelopeMetrics,
  deniedCalls,
  bashTrail,
  lastAssistantText,
  totals,
  tapSummary,
  providerArgs,
  maxCalls,
};
