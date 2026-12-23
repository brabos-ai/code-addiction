#!/usr/bin/env node
'use strict';
/**
 * close-check.cjs — Before /add-build reports completion, compare what the plan asked for
 * (tasks.md beside the ledger) with what the build recorded (build-ledger.md), and list
 * what is still missing instead of refusing blind. Read-only.
 *
 * Usage: node .codeadd/scripts/close-check.cjs <LEDGER_FILE>
 * Output: CLOSE=ok|missing, MISSING_N=<n>, then one `MISSING=<what to do>` line each.
 * Exit:   0 on ok, 1 on missing, 2 on misuse (no ledger).
 *
 * WHAT IT CHECKS (each one a line the build already writes; nothing new to record):
 *   - every T0N task under `## Execution` and T-TEST-NN under `## TDD` has its `complete` line,
 *     and a task with that line is ticked in tasks.md;
 *   - every area (a task's `Service:`) has its `<area>: validated (` line;
 *   - with T-TEST tasks, every area has its `<area>: tests (` line;
 *   - every `fix round N/3` line is either `build-only` or names its re-review (`addressed`);
 *   - the `Final review:` line exists, so a round it opens is checked too (run this after it).
 * No tasks.md (DIRECT mode): only the fix rounds are checked.
 */
const fs = require('node:fs');
const path = require('node:path');

const TASK_LINE = /^- \[([ xX!])\] (T\d+|T-TEST-\d+)\b/;
const SERVICE = /^\s+- Service:\s*([a-z][a-z-]*)/i;

function sections(text) {
  const out = {};
  let name = '';
  for (const line of text.split(/\r?\n/)) {
    const h = /^## (\S+)/.exec(line);
    if (h) name = h[1];
    else (out[name] = out[name] || []).push(line);
  }
  return out;
}

function missing(ledgerFile) {
  const ledger = fs.readFileSync(ledgerFile, 'utf8').split(/\r?\n/);
  const has = (re) => ledger.some((l) => re.test(l));
  const out = [];
  if (!has(/^Final review: /)) out.push('no Final review: line: run ## Final Review first, then re-run this check');
  for (const l of ledger) {
    const m = /^(\S+): fix round (\d+)\/3 \((.*)$/.exec(l);
    if (m && !/^build-only\b/.test(m[3]) && !/\baddressed\b/.test(m[3])) {
      out.push(`${m[1]} fix round ${m[2]} has no re-review: re-review it (STEP add-build.re-review) and write its line`);
    }
  }
  let tasks;
  try {
    tasks = fs.readFileSync(path.join(path.dirname(ledgerFile), 'tasks.md'), 'utf8');
  } catch {
    return out;
  }
  const s = sections(tasks);
  const tdd = (s.TDD || []).map((l) => TASK_LINE.exec(l)).filter(Boolean);
  const areas = new Set();
  let current = null;
  const rows = [...tdd];
  for (const line of s.Execution || []) {
    const t = TASK_LINE.exec(line);
    if (t) { rows.push(t); current = t; continue; }
    const svc = SERVICE.exec(line);
    if (svc && current) areas.add(svc[1].toLowerCase());
  }
  for (const [, tick, id] of rows) {
    const done = has(new RegExp(`^${id}: complete \\(`));
    if (!done) out.push(`${id} has no complete line: build it and commit it with batch-commit --task-id ${id}`);
    else if (tick === ' ') out.push(`${id} is complete in the ledger but not ticked in tasks.md: tick it with Edit`);
  }
  for (const area of areas) {
    if (tdd.length && !has(new RegExp(`^${area}: tests \\(`))) {
      out.push(`${area} has no tests line: dispatch @test-agent for it and commit its tests`);
    }
    if (!has(new RegExp(`^${area}: validated \\(`))) {
      out.push(`${area} has no validated line: run its validator (STEP add-build.validate)`);
    }
  }
  return out;
}

function run(argv) {
  const ledgerFile = argv[2];
  if (!ledgerFile || argv.length !== 3 || !fs.existsSync(ledgerFile)) {
    process.stderr.write('Usage: close-check.cjs <LEDGER_FILE>  (the build ledger must exist)\n');
    return 2;
  }
  const list = missing(ledgerFile);
  process.stdout.write(`CLOSE=${list.length ? 'missing' : 'ok'}\nMISSING_N=${list.length}\n${list.map((m) => `MISSING=${m}\n`).join('')}`);
  return list.length ? 1 : 0;
}

if (require.main === module) process.exitCode = run(process.argv);

module.exports = { missing, run };
