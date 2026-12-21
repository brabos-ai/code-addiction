'use strict';
// batch-commit.cjs — closes one /add-build batch in one call: BASE, stage by path,
// commit with trailers, HEAD, ledger lines with the bracket filled in.
// Run: node --test scripts/tests/batch-commit.test.cjs

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const h = require('./helpers.cjs');

const { DOCS_ROOT, DOCS_LAYOUT } = require(path.join(h.SCRIPTS_DIR, 'docs-root.cjs'));
const LEDGER = `${DOCS_ROOT}/${DOCS_LAYOUT.features}/0003F-signup/build-ledger.md`;
const write = (repo, rel, body) => {
  fs.mkdirSync(path.dirname(path.join(repo, rel)), { recursive: true });
  fs.writeFileSync(path.join(repo, rel), body);
};
const run = (repo, args) => h.runScript('batch-commit', args, { cwd: repo });

test('batch-commit#001 commits only the given paths, with both trailers, and fills the ledger bracket', () => {
  const r = h.makeRepo();
  try {
    const before = r.git('rev-parse', 'HEAD').stdout.trim();
    write(r.repo, 'src/a.js', 'a\n');
    write(r.repo, 'src/b.js', 'b\n');
    write(r.repo, 'src/other.js', 'not this batch\n');
    const res = run(r.repo, [
      '--feature-id', '0003F', '--task-id', 'T02', '--subject', 'feat(notes): add "tags" with $HOME and `ticks`',
      '--ledger', LEDGER,
      '--line', 'T02: complete (commits {BASE}..{HEAD}, BUILD_STATUS=pass, review clean)',
      '--line', 'T02: minor (deferred): magic number',
      '--files', 'src/a.js', 'src/b.js', 'src/gone.js',
    ]);
    assert.equal(res.status, 0, res.output);
    const kv = h.parseKV(res.stdout);
    const after = r.git('rev-parse', 'HEAD').stdout.trim();
    assert.equal(kv.BASE, before);
    assert.equal(kv.HEAD, after);
    assert.equal(kv.STAGED, '2');
    assert.equal(kv.SKIPPED, '1', 'an absent path is skipped, not an error');
    assert.equal(kv.APPENDED, '2');
    const msg = r.git('log', '-1', '--format=%B').stdout;
    assert.match(msg, /^feat\(notes\): add "tags" with \$HOME and `ticks`/, 'the subject is verbatim');
    assert.match(msg, /^Task-Id: T02$/m);
    assert.match(msg, /^Feature-Id: 0003F$/m);
    const files = r.git('show', '--name-only', '--format=', 'HEAD').stdout.trim().split('\n');
    assert.deepEqual(files.sort(), ['src/a.js', 'src/b.js'], 'staged by path, never -A');
    const ledger = h.read(path.join(r.repo, LEDGER));
    assert.ok(ledger.includes(`T02: complete (commits ${before}..${after}, BUILD_STATUS=pass, review clean)\nT02: minor (deferred): magic number\n`), ledger);
  } finally {
    r.cleanup();
  }
});

test('batch-commit#002 without --task-id the commit carries Feature-Id only, and no ledger is touched', () => {
  const r = h.makeRepo();
  try {
    write(r.repo, 'e2e/notes.qa.spec', 'spec\n');
    const res = run(r.repo, ['--feature-id', '0003F', '--subject', 'test(e2e): notes specs', '--files', 'e2e/notes.qa.spec']);
    assert.equal(res.status, 0, res.output);
    const msg = r.git('log', '-1', '--format=%B').stdout;
    assert.doesNotMatch(msg, /Task-Id:/);
    assert.match(msg, /^Feature-Id: 0003F$/m);
    assert.equal(h.parseKV(res.stdout).LEDGER, undefined);
  } finally {
    r.cleanup();
  }
});

test('batch-commit#003 nothing to commit is a failure, never an empty commit', () => {
  const r = h.makeRepo();
  try {
    const before = r.git('rev-parse', 'HEAD').stdout.trim();
    const absent = run(r.repo, ['--feature-id', 'F', '--subject', 's', '--files', 'missing.js']);
    assert.equal(absent.status, 1, absent.output);
    write(r.repo, 'same.js', 'x\n');
    r.git('add', 'same.js');
    r.git('commit', '-q', '-m', 'seed');
    const seeded = r.git('rev-parse', 'HEAD').stdout.trim();
    const unchanged = run(r.repo, ['--feature-id', 'F', '--subject', 's', '--files', 'same.js']);
    assert.equal(unchanged.status, 1, unchanged.output);
    assert.ok(unchanged.stderr.includes('ERROR=nothing staged'), unchanged.stderr);
    assert.equal(r.git('rev-parse', 'HEAD').stdout.trim(), seeded);
    assert.notEqual(seeded, before);
  } finally {
    r.cleanup();
  }
});

test('batch-commit#004 misuse exits 2 before any git write', () => {
  const r = h.makeRepo();
  try {
    write(r.repo, 'a.js', 'a\n');
    const cases = [
      [],
      ['--subject', 's', '--files', 'a.js'],
      ['--feature-id', 'F', '--files', 'a.js'],
      ['--feature-id', 'F', '--subject', 's'],
      ['--feature-id', 'F', '--subject', 's', '--files'],
      ['--feature-id', 'F', '--subject', 's', '--line', 'x', '--files', 'a.js'],
      ['--feature-id', 'F', '--subject', 's', '--ledger', LEDGER, '--line', 'two\nlines', '--files', 'a.js'],
      ['--feature-id', 'F', '--subject', 's', '--bogus', 'x', '--files', 'a.js'],
    ];
    for (const args of cases) {
      const res = run(r.repo, args);
      assert.equal(res.status, 2, `${JSON.stringify(args)}\n${res.output}`);
    }
    assert.equal(r.git('status', '--porcelain').stdout.trim(), '?? a.js', 'nothing was staged');
  } finally {
    r.cleanup();
  }
});

test('batch-commit#005 a ledger refusal after the commit exits 1 and still prints BASE and HEAD', () => {
  const r = h.makeRepo();
  try {
    write(r.repo, 'a.js', 'a\n');
    const res = run(r.repo, ['--feature-id', 'F', '--subject', 's', '--ledger', LEDGER, '--line', 'Final review: ok', '--files', 'a.js']);
    assert.equal(res.status, 1, res.output);
    const kv = h.parseKV(res.stdout);
    assert.ok(kv.BASE && kv.HEAD && kv.BASE !== kv.HEAD, res.stdout);
    assert.ok(res.stderr.includes('the commit landed'), res.stderr);
  } finally {
    r.cleanup();
  }
});
