'use strict';
// Rules found by the end-to-end benchmark (scripts/bench): a single-area build keeps its validator,
// a headless run never reports done over a skipped gate, never chains shell commands its engine would
// hold for approval, waits for a background agent inside the turn, and lets the script number the
// Final review. Static reads of the product source; nothing here writes in the checkout.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const R = path.resolve(__dirname, '..', '..', 'framwork', '.codeadd');
const read = (rel) => fs.readFileSync(path.join(R, rel), 'utf8');

test('a single-area (DIRECT) build still dispatches the area validator', () => {
  const build = read('commands/add-build.md');
  const row = build.split('\n').find((l) => l.startsWith('| **1 area**'));
  assert.ok(row, 'the DIRECT row exists');
  assert.match(row, /validator/, row);
  assert.match(row, /still runs before the commit/, row);
  assert.doesNotMatch(build, /Dispatch via Task tool/, 'no engine-specific tool name in the strategy table');
});

test('agent mode never reports done over a skipped gate and never chains shell commands', () => {
  const never = read('skills/add--agent-interaction/SKILL.md').split('NEVER:')[1];
  assert.ok(never, 'the NEVER list exists');
  assert.match(never, /Report `done` while a gate the command names was skipped or did not pass/);
  assert.match(never, /shell variable, a `\$\(\.\.\.\)`, or commands chained with `&&`, `;` or `\|`/);
});

test('a background agent is waited for inside the turn, with the engine\'s own wait', () => {
  const rules = read('skills/add--subagent-driven-development/references/dispatch-rules.md');
  assert.match(rules.replace(/\s+/g, ' '), /blocking wait or output read/);
});

test('the Final review verdict is written bare and the script adds the review number', () => {
  const discipline = read('skills/add--review-discipline/SKILL.md');
  assert.match(discipline, /Write it bare: `build-ledger\.cjs` appends ` \(after review-NNN\)`/);
  assert.doesNotMatch(discipline, /^ {3}Final review: passed \(after review-NNN\)$/m);
});
