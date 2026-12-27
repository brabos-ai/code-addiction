#!/usr/bin/env node
'use strict';
/**
 * measure.cjs — Where a command's turns went, run by run, from the benchmark's result lines and
 * Claude Code's own transcripts: turns with a tool call and how many of them held a single call,
 * the subagents dispatched, the calls to the build scripts, the permission denials, and the most
 * common turn shapes across the runs. It is the comparison every slice of the slimming plan used.
 *
 * Usage: node scripts/bench/measure.cjs [--last <n>] [--stage <name>] [--results <file>] [--top <n>] [--tokens]
 *   --last     the last n result lines [3]
 *   --stage    the flow command to measure, matched as a substring of the step's stage [add-build]
 *   --results  the result file [.bench/results.jsonl]
 *   --top      how many turn shapes to list [20]
 *   --tokens   also print, per run, where the tokens went: the main thread and each subagent
 *              (input, cache written, cache read, output), and repeated file reads; for
 *              add-review and add-done, also reports acceptance, all files read, and
 *              on-demand route parts read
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
const ROUTE_PART_RE = /\/references\/(?:add-done|add-build)-[a-z0-9-]+\.md$/;
const DETAILED_TOKEN_STAGES = ['add-review', 'add-done'];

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

/** Token usage of one thread's entries, each assistant message counted once by its id. */
function tokensOf(entries) {
  const sum = { turns: 0, input: 0, cacheWrite: 0, cacheRead: 0, output: 0 };
  const seen = new Set();
  for (const entry of entries) {
    const m = entry && entry.message;
    if (!m || m.role !== 'assistant' || !m.usage) continue;
    const key = m.id || entry.uuid;
    if (seen.has(key)) continue;
    seen.add(key);
    sum.turns += 1;
    sum.input += m.usage.input_tokens || 0;
    sum.cacheWrite += m.usage.cache_creation_input_tokens || 0;
    sum.cacheRead += m.usage.cache_read_input_tokens || 0;
    sum.output += m.usage.output_tokens || 0;
  }
  return sum;
}

/** The Agent calls of a thread, in order: the subagent type and description each one named. */
function dispatchesOf(entries) {
  return [...turnsOf(entries).values()]
    .flat()
    .filter((c) => c.name === 'Agent' || c.name === 'Task')
    .map((c) => (c.input && (c.input.subagent_type || c.input.description)) || '?');
}

/** Files a thread read with the Read tool, by path, with how many times. */
function readsOf(entries) {
  const reads = {};
  for (const c of [...turnsOf(entries).values()].flat()) {
    if (c.name !== 'Read' || !c.input || !c.input.file_path) continue;
    const p = String(c.input.file_path)
      .replace(/\\/g, '/')
      .replace(/^.*?\/(\.claude|\.agents|\.opencode|\.cursor|\.codeadd|src|test|tests)\//, '$1/');
    reads[p] = (reads[p] || 0) + 1;
  }
  return reads;
}

/** On-demand route/chapter reference basenames extracted from a reads map or path list. */
function routePartsOf(reads) {
  const keys = Array.isArray(reads) ? reads : Object.keys(reads || {});
  return [...new Set(keys.filter((p) => ROUTE_PART_RE.test(p)).map((p) => path.posix.basename(p)))].sort();
}

function formatAcceptance(acceptance) {
  if (!acceptance || acceptance.pass === null || acceptance.pass === undefined) return '?';
  const fail = acceptance.fail || 0;
  return `${acceptance.pass}/${acceptance.pass + fail}`;
}

/**
 * A session's threads: the main one, and each subagent. Claude Code keeps a subagent either in a
 * file of its own under <session>/subagents/, or in the session's file marked isSidechain with an
 * agentId. Subagents are listed in the order they started, which is the order of the Agent calls.
 */
function threadsOf(session, entries) {
  const main = entries.filter((e) => !e.isSidechain);
  const subs = new Map();
  for (const e of entries) {
    if (!e.isSidechain) continue;
    const id = e.agentId || 'sidechain';
    if (!subs.has(id)) subs.set(id, []);
    subs.get(id).push(e);
  }
  const dir = session && session.dir ? path.join(session.dir, session.id, 'subagents') : null;
  if (dir && fs.existsSync(dir)) {
    for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.jsonl')).sort()) {
      subs.set(f, readEntries(path.join(dir, f)));
    }
  }
  const first = (list) => String((list.find((e) => e.timestamp) || {}).timestamp || '');
  const ordered = [...subs.values()].sort((a, b) => first(a).localeCompare(first(b)));
  const names = dispatchesOf(main);
  return {
    main,
    subagents: ordered.map((list, i) => ({ name: names[i] || `subagent ${i + 1}`, entries: list })),
  };
}

/** One line of token counts, in thousands. */
function tokenLine(label, t) {
  const k = (n) => `${(n / 1000).toFixed(1)}k`;
  return `   ${label}: turns=${t.turns}, input=${k(t.input)}, cache written=${k(t.cacheWrite)}, cache read=${k(t.cacheRead)}, output=${k(t.output)}`;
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

/** A session's transcript file: { dir, id, file }, or null when this machine has none. */
function locate(session) {
  const base = path.join(os.homedir(), '.claude', 'projects');
  if (!session || !fs.existsSync(base)) return null;
  for (const dir of fs.readdirSync(base)) {
    const file = path.join(base, dir, `${session}.jsonl`);
    if (fs.existsSync(file)) return { dir: path.join(base, dir), id: session, file };
  }
  return null;
}

function transcript(session) {
  const found = locate(session);
  return found ? readEntries(found.file) : null;
}

function parseArgs(argv) {
  const opts = { last: 3, stage: 'add-build', results: path.join(REPO, '.bench', 'results.jsonl'), top: 20, tokens: false };
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i];
    if (key === '--tokens') {
      opts.tokens = true;
      i -= 1;
      continue;
    }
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
    process.stderr.write('Usage: measure.cjs [--last <n>] [--stage <name>] [--results <file>] [--top <n>] [--tokens]\n');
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
  const detailedTokens = opts.tokens && DETAILED_TOKEN_STAGES.some((s) => opts.stage.includes(s));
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
    const acceptanceSuffix = detailedTokens ? `, acceptance=${formatAcceptance(run.acceptance)}` : '';
    console.log(
      `run ${i + 1} (${sha}, ${run.outcome || '?'}${acceptanceSuffix}): ${opts.stage} US$ ${sum.cost.toFixed(2)}, ` +
        `turns reported=${sum.reported}, with a tool=${sum.toolTurns}, one call=${sum.singleCallTurns}, ` +
        `subagents=${sum.subagents}, ${SCRIPTS.map((n) => `${n}=${scripts[n]}`).join(', ')}, denied=${sum.denied}` +
        (sum.missing ? `, ${sum.missing} transcript(s) not found` : ''),
    );
    for (const step of steps) for (const d of step.denied || []) console.log(`   denied: ${d}`);
    if (opts.tokens) {
      for (const step of lastPerSession(steps)) {
        const found = locate(step.session || null);
        if (!found) continue;
        const threads = threadsOf(found, readEntries(found.file));
        console.log(tokenLine('main', tokensOf(threads.main)));
        for (const sub of threads.subagents) console.log(tokenLine(sub.name, tokensOf(sub.entries)));
        const mainReads = readsOf(threads.main);
        if (detailedTokens) {
          const entries = Object.entries(mainReads).sort((a, b) => a[0].localeCompare(b[0]));
          console.log(`   files read (${entries.length}):`);
          for (const [p, n] of entries) {
            const tag = ROUTE_PART_RE.test(p) ? ' [on-demand]' : '';
            console.log(`     ${n}x ${p}${tag}`);
          }
          const parts = routePartsOf(mainReads);
          console.log(`   route parts read (${parts.length}): ${parts.length ? parts.join(', ') : 'none'}`);
        } else {
          const reads = Object.entries(mainReads).filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]);
          for (const [p, n] of reads) console.log(`   read ${n}x: ${p}`);
        }
      }
    }
  });
  console.log(`\nmost common turns (${runs.length} runs together):`);
  Object.entries(shapes)
    .sort((a, b) => b[1] - a[1])
    .slice(0, opts.top)
    .forEach(([s, n]) => console.log(`${String(n).padStart(4)} ${s}`));
  return 0;
}

if (require.main === module) process.exit(main(process.argv));
module.exports = { measureEntries, shape, parseArgs, sessionCost, tokensOf, threadsOf, readsOf, routePartsOf, formatAcceptance };
