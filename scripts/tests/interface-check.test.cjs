'use strict';
// interface-check.cjs: every Consumes signature equals a Produces of the earlier task it names.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const SCRIPT = path.resolve(__dirname, '..', '..', 'framwork', '.codeadd', 'scripts', 'interface-check.cjs');

function run(tasksText) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ifc-'));
  const file = path.join(dir, 'tasks.md');
  if (tasksText !== null) fs.writeFileSync(file, tasksText);
  const r = spawnSync(process.execPath, [SCRIPT, file], { encoding: 'utf8' });
  fs.rmSync(dir, { recursive: true, force: true });
  return r;
}

const task = (id, consumes, produces) => [
  `- [ ] ${id} Do something`,
  '  - Service: backend',
  '  - Files: `src/a.js`',
  '  - Deps: -',
  `  - Consumes: ${consumes}`,
  `  - Produces: ${produces}`,
  '  - Verify: `npm test`',
].join('\n');

const doc = (...tasks) => `# Tasks\n\n## TDD\n\n- [ ] T-TEST-01 Contract test (C01)\n\n## Execution\n\n${tasks.join('\n')}\n\n## Acceptance Checklist\n\n- [ ] x\n`;

test('matching signatures pass, with a comma inside a signature and two entries in one Consumes', () => {
  const r = run(doc(
    task('T01', '-', '`normalizeTag(tag: string): string`, `create(title, body, tags)`'),
    task('T02', '`normalizeTag(tag: string): string` (T01), `create(title, body, tags)` (T01)', '-'),
  ));
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /^INTERFACE=pass$/m);
  assert.match(r.stdout, /^PAIRS=2$/m);
});

test('a one-character difference fails and prints both strings', () => {
  const r = run(doc(
    task('T01', '-', '`UserDto.fullName`'),
    task('T02', '`UserDto.name` (T01)', '-'),
  ));
  assert.equal(r.status, 1);
  assert.match(r.stdout, /^INTERFACE=fail$/m);
  assert.match(r.stdout, /INTERFACE MISMATCH — T02 Consumes has no matching Produces on T01/);
  assert.match(r.stdout, /Consumes \(T02\): UserDto\.name/);
  assert.match(r.stdout, /Nearest Produces \(T01\): UserDto\.fullName/);
});

test('prose, a missing producer id, a later producer and the wrong producer all fail', () => {
  const prose = run(doc(task('T01', '-', '`f()`'), task('T02', 'the f helper', '-')));
  assert.equal(prose.status, 1);
  assert.match(prose.stdout, /T02 Consumes is prose/);

  const noId = run(doc(task('T01', '-', '`f()`'), task('T02', '`f()`', '-')));
  assert.equal(noId.status, 1);
  assert.match(noId.stdout, /names no producing task/);

  const later = run(doc(task('T01', '`g()` (T02)', '-'), task('T02', '-', '`g()`')));
  assert.equal(later.status, 1);
  assert.match(later.stdout, /names T02, which is not an earlier task/);

  const wrong = run(doc(task('T01', '-', '`f()`'), task('T02', '-', '`g()`'), task('T03', '`f()` (T02)', '-')));
  assert.equal(wrong.status, 1);
  assert.match(wrong.stdout, /names T02, but the signature is produced by T01/);
});

test('a missing file or a tasks.md with no Execution section is usage, exit 2', () => {
  assert.equal(run(null).status, 2);
  assert.equal(run('# Tasks\n\n## TDD\n').status, 2);
  assert.equal(spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' }).status, 2);
});

function runWithPlan(tasksText, planText) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ifc-'));
  const file = path.join(dir, 'tasks.md');
  fs.writeFileSync(file, tasksText);
  if (planText !== null) fs.writeFileSync(path.join(dir, 'plan.md'), planText);
  const r = spawnSync(process.execPath, [SCRIPT, file], { encoding: 'utf8' });
  fs.rmSync(dir, { recursive: true, force: true });
  return r;
}

test('a TDD plan needs its tests before the code: ## TDD first, and no test task after a code task', () => {
  const plan = '# Plan\n\n## Test Specification\n\n| ID | Test Case |\n';
  const good = doc(task('T01', '-', '`a()`'));
  const ok = runWithPlan(good, plan);
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  assert.match(ok.stdout, /^TDD_ORDER=pass$/m);
  assert.match(runWithPlan(good, null).stdout, /^TDD_ORDER=pass$/m, 'a ## TDD with T-TEST tasks makes the plan TDD');
  const plain = `# Tasks\n\n## Execution\n\n${task('T01', '-', '`a()`')}\n`;
  assert.match(runWithPlan(plain, null).stdout, /^TDD_ORDER=skip$/m, 'no test spec and no TDD tasks, no TDD check');
  const contract = runWithPlan(plain, '# Plan\n\n## Validation\n\n### Contract Tests (from RFs/RNs)\n');
  assert.equal(contract.status, 1, 'Contract Tests in plan.md make the plan TDD');
  assert.match(contract.stdout, /TDD ORDER — no ## TDD section/);

  const after = `# Tasks\n\n## Execution\n\n${task('T01', '-', '`a()`')}\n\n## TDD\n\n- [ ] T-TEST-01 Contract test (C01)\n`;
  const late = runWithPlan(after, plan);
  assert.equal(late.status, 1);
  assert.match(late.stdout, /TDD ORDER — ## TDD comes after ## Execution/);

  const none = runWithPlan(`# Tasks\n\n## Execution\n\n${task('T01', '-', '`a()`')}\n`, plan);
  assert.equal(none.status, 1);
  assert.match(none.stdout, /TDD ORDER — no ## TDD section/);

  const testLast = doc(task('T01', '-', '`a()`'), task('T02', '-', '-').replace('Service: backend', 'Service: test'));
  const last = runWithPlan(testLast, plan);
  assert.equal(last.status, 1);
  assert.match(last.stdout, /TDD ORDER — T02 is a Service: test task in ## Execution/);
});

test('a TDD plan names its spec cases on T-TEST lines, and every case of the spec has one', () => {
  const plan = '# Plan\n\n## Test Specification\n\n| ID | Test Case |\n|----|-----------|\n| C01 | a |\n| C02 | b |\n';
  const one = `# Tasks\n\n## TDD\n\n- [ ] T-TEST-01 Contract test (C01) — \`t.js\`\n\n## Execution\n\n${task('T01', '-', '`a()`')}\n`;
  const missing = runWithPlan(one, plan);
  assert.equal(missing.status, 1);
  assert.match(missing.stdout, /TDD ORDER — spec cases with no T-TEST task: C02/);
  const bare = runWithPlan(one.replace(' (C01)', ''), plan);
  assert.match(bare.stdout, /T-TEST-01 names no spec case/);
  const both = runWithPlan(one.replace('(C01)', '(C01, C02)'), plan);
  assert.equal(both.status, 0, both.stdout);
});

test('a TDD plan refuses an Execution task that writes a T-TEST file', () => {
  const plan = '# Plan\n\n## Test Specification\n\n| C01 | a |\n';
  const dup = `# Tasks\n\n## TDD\n\n- [ ] T-TEST-01 Contract test (C01) — \`test/a.test.js\`\n\n## Execution\n\n${task('T01', '-', '`a()`').replace('`src/a.js`', '`test/a.test.js`')}\n`;
  const res = runWithPlan(dup, plan);
  assert.equal(res.status, 1);
  assert.match(res.stdout, /T01 writes test\/a.test.js, a T-TEST file/);
});
