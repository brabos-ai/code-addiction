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
  const text = read('skills/add--agent-interaction/SKILL.md');
  const closing = text.split('## Closing')[1].split('\n## ')[0].replace(/\s+/g, ' ');
  assert.match(closing, /every validation gate and every `DISPATCH AGENT` step the run passed through/);
  assert.match(closing, /done inline while the engine can dispatch, runs now/);
  assert.match(closing, /the closing is an error stop that names it, never a finished run/);
  assert.match(closing, /A budget, a turn limit or the cost of a step is never a reason to skip it or do it inline/);
  const never = text.split('NEVER:')[1];
  assert.ok(never, 'the NEVER list exists');
  assert.match(never, /shell variable, a `\$\(\.\.\.\)`, or commands chained with `&&`, `;` or `\|`/);
});

test('a background agent is waited for inside the turn, with the engine\'s own wait', () => {
  const rules = read('skills/add--subagent-driven-development/references/dispatch-rules.md');
  assert.match(rules.replace(/\s+/g, ' '), /blocking wait or output read/);
});

test('the script checks the Final review number, and fills it in when it is left out', () => {
  const discipline = read('skills/add--review-discipline/SKILL.md');
  assert.match(discipline.replace(/\s+/g, ' '), /`build-ledger\.cjs` refuses any other number, and fills it in when the verdict is written without it/);
});

test('the plan gates run as scripts, and a single-area plan writes its area plan and test spec itself', () => {
  const plan = read('commands/add-plan.md');
  assert.match(plan, /node \.codeadd\/scripts\/interface-check\.cjs/);
  assert.match(plan, /\*\*One specialist selected:\*\* write its `plan-\[area\]\.md` yourself, from its prompt below, and the TDD test spec too/);
  assert.match(plan, /`@architecture-agent`, the plan review and the readback still run/);
  assert.match(read('fragments/tdd-pipeline/add-plan.md'), /\*\*One specialist selected\*\*.*write `plan-test-spec\.md` yourself/);
  const schemas = read('skills/add--doc-schemas/SKILL.md');
  assert.match(schemas, /node \.codeadd\/scripts\/doc-gate\.cjs <doc path> <SCHEMA>/);
});

