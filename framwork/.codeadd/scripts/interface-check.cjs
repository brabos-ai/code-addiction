#!/usr/bin/env node
'use strict';
// ============================================
// INTERFACE-CHECK (native)
// Compare every `Consumes` of a tasks.md `## Execution` task with the
// `Produces` of the earlier task it names, character for character.
// ============================================
// Usage:  node .codeadd/scripts/interface-check.cjs <TASKS_FILE>
// Output: INTERFACE=pass|fail, PAIRS=<n consumed signatures checked>, TDD_ORDER=pass|fail|skip, and for
//         every miss a block that prints both strings verbatim:
//           INTERFACE MISMATCH — T04 Consumes has no matching Produces on T02
//             Consumes (T04): <the consumed string>
//             Nearest Produces (T02): <the produced string, or "none">
// Exit:   0 pass, 1 fail, 2 usage (no file, or no `## Execution` section).
//
// THE RULE (add--tasks-checklist owns it): a `Consumes` entry is a backticked
// signature followed by the producing task id in parentheses; it passes only
// when that id names an EARLIER task whose `Produces` carries the same string.
// Prose, a missing id, a later or unknown producer and a one-character
// difference all fail. This is a string comparison on purpose: a contract a
// machine cannot match is one a dispatched subagent cannot build against.
// A value of `-` is nothing to check. Dependencies: node:fs and node:path only.
//
// TDD ORDER: the plan is TDD when the plan.md beside tasks.md carries a test spec (a heading that
// starts `Test Spec` or `Contract Tests`, at any level from ## to ####) or tasks.md has a `## TDD`
// section with a `T-TEST-NN` line. Then the tests must come before the code: a `## TDD` section with at least one
// `T-TEST-NN` line, placed before `## Execution`, and no `Service: test` task after a task of
// another service. It prints TDD_ORDER=pass|fail|skip and a TDD ORDER line per problem; a fail
// exits 1 like an interface miss, because a test written after its code has no red phase.

const fs = require('node:fs');
const path = require('node:path');

/** The spec's case ids (C01…) in plan.md's test-spec table rows. */
function specCases(planText) {
  return [...new Set([...String(planText || '').matchAll(/^\|\s*(C\d+)\s*\|/gm)].map((m) => m[1]))];
}

/** The TDD order problems of a tasks.md text: [] when the tests come first and cover the spec. */
function tddOrder(text, planText) {
  const lines = String(text).split(/\r?\n/);
  const tdd = lines.findIndex((l) => /^## TDD\s*$/.test(l));
  const exec = lines.findIndex((l) => /^## Execution\s*$/.test(l));
  const problems = [];
  if (tdd === -1) problems.push('no ## TDD section: the contract tests have no task of their own');
  else {
    let n = 0;
    for (let i = tdd + 1; i < lines.length && !/^## /.test(lines[i]); i += 1) if (/^- \[[ xX!]\] T-TEST-\d+\b/.test(lines[i])) n += 1;
    if (n === 0) problems.push('## TDD holds no T-TEST-NN task');
    const covered = new Set();
    for (let i = tdd + 1; i < lines.length && !/^## /.test(lines[i]); i += 1) {
      const t = /^- \[[ xX!]\] (T-TEST-\d+)\b(.*)$/.exec(lines[i]);
      if (!t) continue;
      const ids = [...t[2].matchAll(/\bC\d+\b/g)].map((m) => m[0]);
      if (ids.length === 0) problems.push(`${t[1]} names no spec case: list its case ids, as (C01, C02)`);
      ids.forEach((id) => covered.add(id));
    }
    const missing = specCases(planText).filter((id) => !covered.has(id));
    if (missing.length) problems.push(`spec cases with no T-TEST task: ${missing.join(', ')}`);
    const testFiles = new Set();
    for (let i = tdd + 1; i < lines.length && !/^## /.test(lines[i]); i += 1) {
      if (/^- \[[ xX!]\] T-TEST-\d+\b/.test(lines[i])) for (const m of lines[i].matchAll(/`([^`]+)`/g)) testFiles.add(m[1].trim());
    }
    let task = null;
    for (let i = exec + 1; exec !== -1 && i < lines.length && !/^## /.test(lines[i]); i += 1) {
      const t = TASK_LINE.exec(lines[i]);
      if (t) task = t[1];
      const files = /^\s+- Files:\s*(.*)$/.exec(lines[i]);
      if (!files || !task) continue;
      const dup = [...files[1].matchAll(/`([^`]+)`/g)].map((m) => m[1].trim()).filter((f) => testFiles.has(f));
      if (dup.length) problems.push(`${task} writes ${dup.join(', ')}, a T-TEST file: the contract tests live in ## TDD only`);
    }
    if (exec !== -1 && tdd > exec) problems.push('## TDD comes after ## Execution: the tests would run after the code');
  }
  let code = null;
  let current = null;
  for (let i = exec + 1; exec !== -1 && i < lines.length && !/^## /.test(lines[i]); i += 1) {
    const t = TASK_LINE.exec(lines[i]);
    if (t) current = t[1];
    const svc = /^\s+- Service:\s*(\S+)/.exec(lines[i]);
    if (!svc || !current) continue;
    if (svc[1].toLowerCase() !== 'test') code = code || current;
    else problems.push(`${current} is a Service: test task in ## Execution: in a TDD plan the tests are T-TEST lines in ## TDD`);
  }
  return problems;
}

/** The plan.md beside the tasks file, or '' when there is none. */
function planOf(file) {
  try {
    return fs.readFileSync(path.join(path.dirname(file), 'plan.md'), 'utf8');
  } catch {
    return '';
  }
}

/** True when the plan carries a test specification, or tasks.md already has TDD tasks. */
function isTdd(file, text) {
  if (/^## TDD\s*$/m.test(text) && /^- \[[ xX!]\] T-TEST-\d+\b/m.test(text)) return true;
  try {
    return /^#{2,4} (Test Spec|Contract Tests)/m.test(fs.readFileSync(path.join(path.dirname(file), 'plan.md'), 'utf8'));
  } catch {
    return false;
  }
}

const TASK_LINE = /^- \[[ xX!]\] (T(\d+))\b/;
const SUB = (key) => new RegExp(`^\\s+- ${key}:\\s*(.*)$`);
const CONSUMES = SUB('Consumes');
const PRODUCES = SUB('Produces');

/** The tasks under `## Execution`, in file order: { id, n, consumes: raw|null, produces: raw|null }. */
function parseExecution(text) {
  const lines = String(text).split(/\r?\n/);
  const start = lines.findIndex((l) => /^## Execution\s*$/.test(l));
  if (start === -1) return null;
  const tasks = [];
  for (let i = start + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^## /.test(line)) break;
    const t = TASK_LINE.exec(line);
    if (t) {
      tasks.push({ id: t[1], n: Number(t[2]), consumes: null, produces: null });
      continue;
    }
    const cur = tasks[tasks.length - 1];
    if (!cur) continue;
    const c = CONSUMES.exec(line);
    if (c) cur.consumes = c[1].trim();
    const p = PRODUCES.exec(line);
    if (p) cur.produces = p[1].trim();
  }
  return tasks;
}

const spans = (raw) => [...String(raw || '').matchAll(/`([^`]+)`/g)].map((m) => m[1]);
const isNone = (raw) => raw === null || raw === '' || raw === '-';

/** Every consumed entry of one `Consumes` value: { sig, from } (from null when no id follows). */
function consumedEntries(raw) {
  const out = [];
  const re = /`([^`]+)`\s*(?:\((T\d+)\))?/g;
  let m;
  while ((m = re.exec(raw)) !== null) out.push({ sig: m[1], from: m[2] || null });
  return out;
}

function check(tasks) {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const misses = [];
  let pairs = 0;
  for (const t of tasks) {
    if (isNone(t.consumes)) continue;
    const entries = consumedEntries(t.consumes);
    if (entries.length === 0) {
      misses.push({ task: t.id, consumed: t.consumes, producer: null, nearest: 'none', why: 'is prose, not a backticked signature' });
      continue;
    }
    for (const { sig, from } of entries) {
      pairs += 1;
      const producer = from ? byId.get(from) : null;
      if (!from || !producer || producer.n >= t.n || !spans(producer.produces).includes(sig)) {
        const earlier = tasks.find((p) => p.n < t.n && spans(p.produces).includes(sig));
        let why;
        if (!from) why = 'names no producing task';
        else if (!producer) why = `names ${from}, which is not an Execution task`;
        else if (producer.n >= t.n) why = `names ${from}, which is not an earlier task`;
        else if (earlier) why = `names ${from}, but the signature is produced by ${earlier.id}`;
        else why = `has no matching Produces on ${from}`;
        const shown = producer || earlier;
        const nearest = shown && !isNone(shown.produces) ? spans(shown.produces).join(', ') || shown.produces : 'none';
        misses.push({ task: t.id, consumed: sig, producer: shown ? shown.id : from, nearest, why });
      }
    }
  }
  return { pairs, misses };
}

function main(argv) {
  const file = argv[2];
  if (!file || argv.length > 3) {
    process.stderr.write('Usage: interface-check.cjs <TASKS_FILE>\n');
    return 2;
  }
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    process.stderr.write(`Cannot read ${file}\n`);
    return 2;
  }
  const tasks = parseExecution(text);
  if (!tasks) {
    process.stderr.write(`${file} has no "## Execution" section\n`);
    return 2;
  }
  const { pairs, misses } = check(tasks);
  const order = isTdd(file, text) ? tddOrder(text, planOf(file)) : null;
  const lines = [`INTERFACE=${misses.length ? 'fail' : 'pass'}`, `PAIRS=${pairs}`];
  lines.push(`TDD_ORDER=${order === null ? 'skip' : order.length ? 'fail' : 'pass'}`);
  for (const problem of order || []) lines.push(`TDD ORDER — ${problem}`);
  for (const m of misses) {
    lines.push(`INTERFACE MISMATCH — ${m.task} Consumes ${m.why}`);
    lines.push(`  Consumes (${m.task}): ${m.consumed}`);
    lines.push(`  Nearest Produces (${m.producer || 'none'}): ${m.nearest}`);
  }
  process.stdout.write(`${lines.join('\n')}\n`);
  return misses.length || (order && order.length) ? 1 : 0;
}

if (require.main === module) process.exit(main(process.argv));
module.exports = { parseExecution, consumedEntries, check, main, tddOrder };
