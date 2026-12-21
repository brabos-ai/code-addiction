#!/usr/bin/env node
'use strict';
/**
 * measure.cjs — Where a command's turns went, run by run, from the benchmark's result lines and
 * Claude Code's own transcripts: turns with a tool call and how many of them held a single call,
 * the subagents dispatched, the calls to the build scripts, the permission denials, and the most
 * common turn shapes across the runs. It is the comparison every slice of the slimming plan used.
 *
 * Usage: node scripts/bench/measure.cjs [--last <n>] [--stage <name>] [--results <file>] [--top <n>]
 *   --last     the last n result lines [3]
 *   --stage    the flow command to measure, matched as a substring of the step's stage [add-build]
 *   --results  the result file [.bench/results.jsonl]
 *   --top      how many turn shapes to list [20]
 * Exit: 0 printed, 1 no result file, 2 usage.
 *
 * A transcript logs each tool call more than once, so calls are counted once per tool_use id, and a
 * turn is one assistant message id. A command that stopped on a question and was resumed is two
 * steps of ONE session: its transcript is read once, and its cost is the last step's, because a
 * resumed call reports the session's running total (as lib.totals counts it). Reads ~/.claude/projects on this machine; it never sends
 * anything anywhere.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const REPO = path.resolve(__dirname, '..', '..');
const SCRIPTS = ['build-ledger.cjs', 'batch-commit.cjs'];

/** A short shape for one tool call: the tool, and for Bash its first two words. */
function shape(call) {
  if (call.name !== 'Bash') return call.name;
  const cmd = String((call.input && call.input.command) || '')
    .replace(/^cd [^&;]+(&&|;)\s*/, '')
    .trim();
  return `Bash:${cmd.split(/\s+/).slice(0, 2).join(' ').replace(/^node \.codeadd\/scripts\//, '')}`;
}

/** Turns of one transcript: Map(message id → [tool calls]), each call once. */
function turnsOf(entries) {
  const turns = new Map();
  const seen = new Set();
  for (const entry of entries) {
    const m = entry && entry.message;
    if (!m || m.role !== 'assistant' || !Array.isArray(m.content)) continue;
    for (const c of m.content) {
      if (!c || c.type !== 'tool_use' || seen.has(c.id)) continue;
      seen.add(c.id);
      const key = m.id || entry.uuid;
      if (!turns.has(key)) turns.set(key, []);
      turns.get(key).push(c);
    }
  }
  return turns;
}

/** The numbers for one session's transcript entries. */
function measureEntries(entries) {
  const turns = [...turnsOf(entries).values()];
  const calls = turns.flat();
  const scripts = {};
  for (const name of SCRIPTS) {
    scripts[name] = calls.filter((c) => c.name === 'Bash' && String((c.input && c.input.command) || '').includes(name)).length;
  }
  return {
    toolTurns: turns.length,
    singleCallTurns: turns.filter((t) => t.length === 1).length,
    subagents: calls.filter((c) => c.name === 'Agent' || c.name === 'Task').length,
    scripts,
    shapes: turns.map((t) => t.map(shape).sort().join(' + ')),
  };
}

/** One step per session, the last: a resumed command is two steps of one session. */
function lastPerSession(steps) {
  const last = new Map();
  for (const s of steps) last.set(s.session || `anon-${last.size}`, s);
  return [...last.values()];
}

/** A command's cost: each session's last step, since a resumed call reports the running total. */
function sessionCost(steps) {
  return lastPerSession(steps).reduce((sum, s) => sum + (s.cost_usd || 0), 0);
}

function readEntries(file) {
  const out = [];
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    try {
      out.push(JSON.parse(line));
    } catch {
      // a partial last line is not an entry
    }
  }
  return out;
}

function transcript(session) {
  const base = path.join(os.homedir(), '.claude', 'projects');
  if (!session || !fs.existsSync(base)) return null;
  for (const dir of fs.readdirSync(base)) {
    const file = path.join(base, dir, `${session}.jsonl`);
    if (fs.existsSync(file)) return readEntries(file);
  }
  return null;
}

function parseArgs(argv) {
  const opts = { last: 3, stage: 'add-build', results: path.join(REPO, '.bench', 'results.jsonl'), top: 20 };
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i];
    const value = argv[i + 1];
    if (!['--last', '--stage', '--results', '--top'].includes(key) || value === undefined) return null;
    opts[key.slice(2)] = ['--last', '--top'].includes(key) ? Number.parseInt(value, 10) : value;
  }
  if (!(opts.last > 0) || !(opts.top > 0)) return null;
  return opts;
}

function main(argv) {
  const opts = parseArgs(argv.slice(2));
  if (!opts) {
    process.stderr.write('Usage: measure.cjs [--last <n>] [--stage <name>] [--results <file>] [--top <n>]\n');
    return 2;
  }
  if (!fs.existsSync(opts.results)) {
    process.stderr.write(`No result file at ${opts.results}\n`);
    return 1;
  }
  const runs = fs
    .readFileSync(opts.results, 'utf8')
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l))
    .slice(-opts.last);
  const shapes = {};
  runs.forEach((run, i) => {
    const steps = (run.steps || []).filter((s) => String(s.stage || '').includes(opts.stage));
    const sum = { reported: 0, cost: 0, toolTurns: 0, singleCallTurns: 0, subagents: 0, denied: 0, missing: 0 };
    const scripts = Object.fromEntries(SCRIPTS.map((n) => [n, 0]));
    for (const step of steps) {
      sum.reported += step.turns || 0;
      sum.denied += (step.denied || []).length;
    }
    sum.cost = sessionCost(steps);
    for (const step of lastPerSession(steps)) {
      const entries = transcript(step.session || null);
      if (!entries) {
        sum.missing += 1;
        continue;
      }
      const m = measureEntries(entries);
      sum.toolTurns += m.toolTurns;
      sum.singleCallTurns += m.singleCallTurns;
      sum.subagents += m.subagents;
      for (const n of SCRIPTS) scripts[n] += m.scripts[n];
      for (const s of m.shapes) shapes[s] = (shapes[s] || 0) + 1;
    }
    const sha = run.candidate && run.candidate.sha ? String(run.candidate.sha).slice(0, 7) : '?';
    console.log(
      `run ${i + 1} (${sha}, ${run.outcome || '?'}): ${opts.stage} US$ ${sum.cost.toFixed(2)}, ` +
        `turns reported=${sum.reported}, with a tool=${sum.toolTurns}, one call=${sum.singleCallTurns}, ` +
        `subagents=${sum.subagents}, ${SCRIPTS.map((n) => `${n}=${scripts[n]}`).join(', ')}, denied=${sum.denied}` +
        (sum.missing ? `, ${sum.missing} transcript(s) not found` : ''),
    );
    for (const step of steps) for (const d of step.denied || []) console.log(`   denied: ${d}`);
  });
  console.log(`\nmost common turns (${runs.length} runs together):`);
  Object.entries(shapes)
    .sort((a, b) => b[1] - a[1])
    .slice(0, opts.top)
    .forEach(([s, n]) => console.log(`${String(n).padStart(4)} ${s}`));
  return 0;
}

if (require.main === module) process.exit(main(process.argv));
module.exports = { measureEntries, shape, parseArgs, sessionCost };
