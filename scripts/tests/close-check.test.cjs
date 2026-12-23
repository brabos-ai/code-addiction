'use strict';
// close-check.cjs: lists what tasks.md asked for and build-ledger.md does not show yet.
// Run: node --test scripts/tests/close-check.test.cjs

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const SCRIPT = path.join(__dirname, '..', '..', 'framwork', '.codeadd', 'scripts', 'close-check.cjs');

function feature(tasks, ledger) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'close-check-'));
  if (tasks !== null) fs.writeFileSync(path.join(dir, 'tasks.md'), tasks);
  fs.writeFileSync(path.join(dir, 'build-ledger.md'), ledger);
  return path.join(dir, 'build-ledger.md');
}

function run(ledger) {
  return spawnSync(process.execPath, [SCRIPT, ledger], { encoding: 'utf8' });
}

const TASKS = [
  '# Tasks', '', '## TDD', '', '- [x] T-TEST-01 Contract (C01) — `test/a.test.js`', '',
  '## Execution', '', '- [x] T01 Endpoint', '  - Service: backend', '- [ ] T02 Table', '  - Service: database', '',
].join('\n');

test('close-check#001 a finished TDD build closes ok', () => {
  const ledger = feature(TASKS.replace('- [ ] T02', '- [x] T02'), [
    'T-TEST-01: complete (commits a..b, BUILD_STATUS=red)',
    'T01: complete (commits b..c, BUILD_STATUS=pass)',
    'T02: complete (commits c..d, BUILD_STATUS=pass)',
    'backend: tests (2 added, commits d..e, BUILD_STATUS=pass)',
    'database: tests (1 added, commits e..f, BUILD_STATUS=pass)',
    'backend: validated (commits a..f, 0 violations, SPEC_STATUS=complete)',
    'database: validated (commits a..f, 0 violations, SPEC_STATUS=complete)',
    'T01: fix round 1/3 (build-only — build green, tests green; commits f..g)',
    'database: fix round 1/3 (1 addressed, 0 open; commits g..h)',
    'Final review: passed (after review-000)',
  ].join('\n'));
  const res = run(ledger);
  assert.equal(res.status, 0, res.stdout + res.stderr);
  assert.match(res.stdout, /^CLOSE=ok$/m);
  assert.match(res.stdout, /^MISSING_N=0$/m);
});

test('close-check#002 lists every gap at once, with what to do', () => {
  const ledger = feature(TASKS, [
    'T-TEST-01: complete (commits a..b, BUILD_STATUS=red)',
    'T02: complete (commits c..d, BUILD_STATUS=pass)',
    'backend: validated (commits a..f, 0 violations, SPEC_STATUS=complete)',
    'T01: fix round 1/3 (commits f..g)',
  ].join('\n'));
  const res = run(ledger);
  assert.equal(res.status, 1);
  assert.match(res.stdout, /^CLOSE=missing$/m);
  assert.match(res.stdout, /MISSING=T01 has no complete line/);
  assert.match(res.stdout, /MISSING=T02 is complete in the ledger but not ticked/);
  assert.match(res.stdout, /MISSING=backend has no tests line/);
  assert.match(res.stdout, /MISSING=database has no tests line/);
  assert.match(res.stdout, /MISSING=database has no validated line/);
  assert.match(res.stdout, /MISSING=T01 fix round 1 has no re-review/);
  assert.match(res.stdout, /MISSING=no Final review: line/);
  assert.match(res.stdout, /^MISSING_N=7$/m);
});

test('close-check#003 without tasks.md only the fix rounds are checked; no ledger is misuse', () => {
  const ok = feature(null, 'T01: fix round 1/3 (2 addressed, 0 open; commits a..b)\nFinal review: passed (after review-000)\n');
  assert.equal(run(ok).status, 0);
  assert.equal(run(path.join(path.dirname(ok), 'nope.md')).status, 2);
});
