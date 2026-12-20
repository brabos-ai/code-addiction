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

const doc = (...tasks) => `# Tasks\n\n## TDD\n\n- [ ] T-TEST-01 Contract test\n\n## Execution\n\n${tasks.join('\n')}\n\n## Acceptance Checklist\n\n- [ ] x\n`;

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
