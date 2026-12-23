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
const OK = ['--verify', 'node -e "process.exit(0)"'];

test('batch-commit#001 commits only the given paths, with both trailers, and fills the ledger bracket', () => {
  const r = h.makeRepo();
  try {
    const before = r.git('rev-parse', 'HEAD').stdout.trim();
    write(r.repo, 'src/a.js', 'a\n');
    write(r.repo, 'src/b.js', 'b\n');
    write(r.repo, 'src/other.js', 'not this batch\n');
    const res = run(r.repo, [
      ...OK, '--feature-id', '0003F', '--task-id', 'T02', '--subject', 'feat(notes): add "tags" with $HOME and `ticks`',
      '--ledger', LEDGER,
      '--line', 'T02: complete (commits {BASE}..{HEAD}, BUILD_STATUS={STATUS}, review clean)',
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
    assert.equal(kv.VERIFIED, '1');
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
    const res = run(r.repo, [...OK, '--feature-id', '0003F', '--subject', 'test(e2e): notes specs', '--files', 'e2e/notes.qa.spec']);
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
    const absent = run(r.repo, [...OK, '--feature-id', 'F', '--subject', 's', '--files', 'missing.js']);
    assert.equal(absent.status, 1, absent.output);
    write(r.repo, 'same.js', 'x\n');
    r.git('add', 'same.js');
    r.git('commit', '-q', '-m', 'seed');
    const seeded = r.git('rev-parse', 'HEAD').stdout.trim();
    const unchanged = run(r.repo, [...OK, '--feature-id', 'F', '--subject', 's', '--files', 'same.js']);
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
      [...OK, '--subject', 's', '--files', 'a.js'],
      [...OK, '--feature-id', 'F', '--files', 'a.js'],
      [...OK, '--feature-id', 'F', '--subject', 's'],
      [...OK, '--feature-id', 'F', '--subject', 's', '--files'],
      [...OK, '--feature-id', 'F', '--subject', 's', '--line', 'x', '--files', 'a.js'],
      [...OK, '--feature-id', 'F', '--subject', 's', '--ledger', LEDGER, '--line', 'two\nlines', '--files', 'a.js'],
      ['--feature-id', 'F', '--subject', 's', '--bogus', 'x', '--files', 'a.js'],
      ['--feature-id', 'F', '--subject', 's', '--files', 'a.js'],
      ['--feature-id', 'F', '--subject', 's', '--verify', ' ', '--files', 'a.js'],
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
    const res = run(r.repo, [...OK, '--feature-id', 'F', '--subject', 's', '--ledger', LEDGER, '--line', 'Final review: ok', '--files', 'a.js']);
    assert.equal(res.status, 1, res.output);
    const kv = h.parseKV(res.stdout);
    assert.ok(kv.BASE && kv.HEAD && kv.BASE !== kv.HEAD, res.stdout);
    assert.ok(res.stderr.includes('the commit landed'), res.stderr);
  } finally {
    r.cleanup();
  }
});

test('batch-commit#006 a failing verify stops everything: nothing staged, no commit, no ledger line', () => {
  const r = h.makeRepo();
  try {
    const before = r.git('rev-parse', 'HEAD').stdout.trim();
    write(r.repo, 'a.js', 'a\n');
    const res = run(r.repo, [
      '--verify', 'node -e "process.exit(0)"',
      '--verify', 'node -e "console.log(\'4 failing\'); process.exit(3)"',
      '--feature-id', 'F', '--task-id', 'T03', '--subject', 's', '--ledger', LEDGER,
      '--line', 'T03: complete (commits {BASE}..{HEAD}, BUILD_STATUS={STATUS}, review clean)', '--files', 'a.js',
    ]);
    assert.equal(res.status, 1, res.output);
    const kv = h.parseKV(res.stdout);
    assert.equal(kv.EXIT, '3');
    assert.ok(kv.VERIFY_FAILED.includes('process.exit(3)'), res.stdout);
    assert.ok(res.stderr.includes('4 failing'), 'the end of the failing output is shown');
    assert.equal(kv.BASE, undefined, 'no commit contract');
    assert.equal(r.git('rev-parse', 'HEAD').stdout.trim(), before, 'no commit');
    assert.equal(r.git('status', '--porcelain').stdout.trim(), '?? a.js', 'nothing staged');
    assert.equal(fs.existsSync(path.join(r.repo, LEDGER)), false, 'no ledger line');
  } finally {
    r.cleanup();
  }
});

test('batch-commit#007 --expect-red commits a TDD red phase only when the test fails, and records red', () => {
  const r = h.makeRepo();
  try {
    write(r.repo, 'notes.test.js', 'test\n');
    const fails = 'node -e "process.exit(1)"';
    const passes = 'node -e "process.exit(0)"';
    const early = run(r.repo, [...OK, '--expect-red', passes, '--feature-id', 'F', '--task-id', 'T01', '--subject', 's', '--files', 'notes.test.js']);
    assert.equal(early.status, 1, early.output);
    assert.ok(h.parseKV(early.stdout).VERIFY_UNEXPECTED_PASS, early.stdout);
    assert.equal(r.git('status', '--porcelain').stdout.trim(), '?? notes.test.js', 'nothing staged');

    const lie = run(r.repo, [...OK, '--expect-red', fails, '--feature-id', 'F', '--task-id', 'T01', '--subject', 's',
      '--ledger', LEDGER, '--line', 'T01: complete (commits {BASE}..{HEAD}, BUILD_STATUS=pass)', '--files', 'notes.test.js']);
    assert.equal(lie.status, 2, 'a red phase cannot claim pass');

    const res = run(r.repo, [...OK, '--expect-red', fails, '--feature-id', 'F', '--task-id', 'T01', '--subject', 'test: red',
      '--ledger', LEDGER, '--line', 'T01: complete (commits {BASE}..{HEAD}, BUILD_STATUS={STATUS})', '--files', 'notes.test.js']);
    assert.equal(res.status, 0, res.output);
    const kv = h.parseKV(res.stdout);
    assert.equal(kv.STATUS, 'red');
    assert.equal(kv.VERIFIED, '2');
    assert.ok(h.read(path.join(r.repo, LEDGER)).includes(`T01: complete (commits ${kv.BASE}..${kv.HEAD}, BUILD_STATUS=red)`));
  } finally {
    r.cleanup();
  }
});

test('batch-commit#008 a syntax check is no verify, and one commit holds one task', () => {
  const r = h.makeRepo();
  try {
    write(r.repo, 'a.js', 'a\n');
    for (const args of [
      ['--verify', 'node --check a.js', '--feature-id', 'F', '--subject', 's', '--files', 'a.js'],
      ['--verify', 'echo ok', '--feature-id', 'F', '--subject', 's', '--files', 'a.js'],
      [...OK, '--feature-id', 'F', '--task-id', 'T00-T05', '--subject', 's', '--files', 'a.js'],
      [...OK, '--feature-id', 'F', '--task-id', 'T01,T02', '--subject', 's', '--files', 'a.js'],
      [...OK, '--feature-id', 'F', '--task-id', 'T01', '--subject', 's', '--ledger', LEDGER, '--line', 'T02: complete', '--files', 'a.js'],
    ]) {
      const res = run(r.repo, args);
      assert.equal(res.status, 2, `${JSON.stringify(args)}\n${res.output}`);
    }
    const area = run(r.repo, [...OK, '--feature-id', 'F', '--task-id', 'backend', '--subject', 's', '--files', 'a.js']);
    assert.equal(area.status, 0, area.output);
  } finally {
    r.cleanup();
  }
});

test('batch-commit#009 run from inside .codeadd/docs, it works from the project root', () => {
  const r = h.makeRepo();
  try {
    const deep = path.join(r.repo, '.codeadd/docs/features/0003F-signup');
    fs.mkdirSync(deep, { recursive: true });
    write(r.repo, 'src/a.js', 'a\n');
    const res = h.runScript('batch-commit', [...OK, '--feature-id', 'F', '--task-id', 'T01', '--subject', 's',
      '--ledger', '.codeadd/docs/features/0003F-signup/build-ledger.md', '--line', 'T01: complete (commits {BASE}..{HEAD}, BUILD_STATUS={STATUS})',
      '--files', 'src/a.js'], { cwd: deep });
    assert.equal(res.status, 0, res.output);
    assert.deepEqual(r.git('show', '--name-only', '--format=', 'HEAD').stdout.trim().split('\n'), ['src/a.js']);
    assert.ok(fs.existsSync(path.join(deep, 'build-ledger.md')), 'the ledger path is taken from the root');
  } finally {
    r.cleanup();
  }
});

test('batch-commit#010 --tasks requires the task\'s own Verify; a later-task dependency is recorded as partial', () => {
  const r = h.makeRepo();
  try {
    const own = 'node -e "process.exit(1)"';
    write(r.repo, 'tasks.md', `## Execution\n- [ ] T02 add tags\n  - Files: src/a.js\n  - Verify: \`${own}\`\n- [ ] T03 other\n  - Verify: browser check\n`);
    write(r.repo, 'src/a.js', 'a\n');
    const base = ['--feature-id', 'F', '--task-id', 'T02', '--subject', 's', '--tasks', 'tasks.md'];
    const filtered = run(r.repo, [...OK, ...base, '--files', 'src/a.js']);
    assert.equal(filtered.status, 2, 'a verify that is not the task\'s own is refused');
    assert.ok(filtered.stderr.includes('own Verify'), filtered.stderr);
    const claim = run(r.repo, [...OK, ...base, '--partial', own, '--ledger', LEDGER, '--line', 'T02: complete (BUILD_STATUS=pass)', '--files', 'src/a.js']);
    assert.equal(claim.status, 2, 'a partial commit cannot claim pass');
    assert.equal(r.git('status', '--porcelain').stdout.includes('A '), false, 'nothing staged');
    const res = run(r.repo, [...OK, ...base, '--partial', own, '--ledger', LEDGER,
      '--line', 'T02: complete (commits {BASE}..{HEAD}, BUILD_STATUS={STATUS})', '--files', 'src/a.js']);
    assert.equal(res.status, 0, res.output);
    const kv = h.parseKV(res.stdout);
    assert.equal(kv.STATUS, 'partial');
    assert.ok(h.read(path.join(r.repo, LEDGER)).includes('BUILD_STATUS=partial'));
    const missing = run(r.repo, [...OK, '--feature-id', 'F', '--task-id', 'T09', '--subject', 's', '--tasks', 'tasks.md', '--files', 'src/a.js']);
    assert.equal(missing.status, 2, 'a task absent from tasks.md is refused');
  } finally {
    r.cleanup();
  }
});

test('batch-commit#011 the outcome is the last thing on stdout, success or failure', () => {
  const r = h.makeRepo();
  try {
    write(r.repo, 'a.js', 'a\n');
    const last = (out) => out.trim().split('\n').slice(-2).join('\n');
    const bad = run(r.repo, ['--verify', 'node -e "process.exit(4)"', '--feature-id', 'F', '--subject', 's', '--files', 'a.js']);
    assert.match(last(bad.stdout), /^VERIFY_FAILED=.*\nEXIT=4$/);
    const good = run(r.repo, [...OK, '--feature-id', 'F', '--subject', 's', '--ledger', LEDGER, '--line', 'x: done', '--files', 'a.js']);
    assert.equal(last(good.stdout), 'STATUS=pass\nRESULT=committed');
  } finally {
    r.cleanup();
  }
});

test('batch-commit#012 a --partial stands alone, and a load-only command is no verify', () => {
  const r = h.makeRepo();
  try {
    write(r.repo, 'src/a.js', 'module.exports = 1;\n');
    const loadOnly = run(r.repo, ['--verify', 'node -e "require(\'./src/a.js\')"', '--partial', 'node -e "process.exit(1)"',
      '--feature-id', 'F', '--task-id', 'T02', '--subject', 's', '--files', 'src/a.js']);
    assert.equal(loadOnly.status, 2, loadOnly.output);
    const alone = run(r.repo, ['--partial', 'node -e "process.exit(1)"', '--feature-id', 'F', '--task-id', 'T02',
      '--subject', 's', '--ledger', LEDGER, '--line', 'T02: complete (commits {BASE}..{HEAD}, BUILD_STATUS={STATUS})', '--files', 'src/a.js']);
    assert.equal(alone.status, 0, alone.output);
    assert.equal(h.parseKV(alone.stdout).STATUS, 'partial');
  } finally {
    r.cleanup();
  }
});

test('batch-commit#013 --help prints the usage and exits 0; a task line needs --task-id', () => {
  const r = h.makeRepo();
  try {
    const help = run(r.repo, ['--help']);
    assert.equal(help.status, 0, help.output);
    assert.match(help.stdout, /^Usage: batch-commit\.cjs/);
    write(r.repo, 'a.js', 'a\n');
    const noId = run(r.repo, [...OK, '--feature-id', 'F', '--subject', 's', '--ledger', LEDGER, '--line', 'T02: complete (commits {BASE}..{HEAD})', '--files', 'a.js']);
    assert.equal(noId.status, 2, noId.output);
  } finally {
    r.cleanup();
  }
});

test('batch-commit#014 a --line writes no status of its own: only {STATUS}, which the script fills in', () => {
  const r = h.makeRepo();
  try {
    write(r.repo, 'src/a.js', 'a\n');
    for (const status of ['pass', 'partial', 'red']) {
      const res = run(r.repo, ['--partial', 'node -e "process.exit(1)"', '--feature-id', 'F', '--task-id', 'T02', '--subject', 's',
        '--ledger', LEDGER, '--line', `T02: complete (commits {BASE}..{HEAD}, BUILD_STATUS=${status})`, '--files', 'src/a.js']);
      assert.equal(res.status, 2, `${status}\n${res.output}`);
      assert.ok(res.stderr.includes('BUILD_STATUS={STATUS}'), res.stderr);
    }
    assert.equal(r.git('status', '--porcelain').stdout.includes('A '), false, 'nothing staged');
  } finally {
    r.cleanup();
  }
});

test('batch-commit#015 a TDD contract test is one task: T-TEST-NN, its own test file as --expect-red', () => {
  const r = h.makeRepo();
  try {
    write(r.repo, 'tasks.md', '## TDD\n- [ ] T-TEST-01 Contract test for RF01 — `tests/a.test.js`\n- [ ] T-TEST-02 Contract test for RN01 — `tests/b.test.js`\n\n## Execution\n- [ ] T01 add a\n  - Verify: `node tests/a.test.js`\n');
    write(r.repo, 'tests/a.test.js', 'process.exit(1);\n');
    write(r.repo, 'tests/b.test.js', 'process.exit(1);\n');
    const base = ['--feature-id', 'F', '--subject', 'test: red', '--tasks', 'tasks.md', '--ledger', LEDGER];
    const range = run(r.repo, [...OK, ...base, '--task-id', 'T-TEST-01..03', '--expect-red', 'node tests/a.test.js', '--files', 'tests/a.test.js']);
    assert.equal(range.status, 2, 'a range of test tasks is refused');
    const other = run(r.repo, [...OK, ...base, '--task-id', 'T-TEST-01', '--expect-red', 'node tests/b.test.js', '--files', 'tests/a.test.js']);
    assert.equal(other.status, 2, 'the red phase must run the task\'s own test file');
    assert.ok(other.stderr.includes('tests/a.test.js'), other.stderr);
    const both = run(r.repo, [...OK, ...base, '--task-id', 'T-TEST-01', '--expect-red', 'node tests/a.test.js',
      '--line', 'T-TEST-02: complete (commits {BASE}..{HEAD}, BUILD_STATUS={STATUS})', '--files', 'tests/a.test.js']);
    assert.equal(both.status, 2, 'another test task\'s line is refused');
    const noId = run(r.repo, [...OK, '--feature-id', 'F', '--subject', 's', '--ledger', LEDGER,
      '--line', 'T-TEST-01: complete (commits {BASE}..{HEAD}, BUILD_STATUS={STATUS})', '--files', 'tests/a.test.js']);
    assert.equal(noId.status, 2, 'a test task\'s line needs --task-id');
    const missing = run(r.repo, [...OK, ...base, '--task-id', 'T-TEST-09', '--expect-red', 'node tests/a.test.js', '--files', 'tests/a.test.js']);
    assert.equal(missing.status, 2, 'a test task absent from tasks.md is refused');
    const res = run(r.repo, [...OK, ...base, '--task-id', 'T-TEST-01', '--expect-red', 'node tests/a.test.js',
      '--line', 'T-TEST-01: complete (commits {BASE}..{HEAD}, BUILD_STATUS={STATUS})', '--files', 'tests/a.test.js']);
    assert.equal(res.status, 0, res.output);
    const kv = h.parseKV(res.stdout);
    assert.equal(kv.STATUS, 'red');
    assert.match(r.git('log', '-1', '--format=%B').stdout, /^Task-Id: T-TEST-01$/m);
    assert.ok(h.read(path.join(r.repo, LEDGER)).includes(`T-TEST-01: complete (commits ${kv.BASE}..${kv.HEAD}, BUILD_STATUS=red)`));
  } finally {
    r.cleanup();
  }
});

test('batch-commit#016 a complete line carries BUILD_STATUS={STATUS} and no status word of its own', () => {
  const r = h.makeRepo();
  try {
    write(r.repo, 'src/a.js', 'a\n');
    const base = [...OK, '--feature-id', 'F', '--task-id', 'T02', '--subject', 's', '--ledger', LEDGER];
    for (const line of ['T02: complete (commits {BASE}..{HEAD}, red)', 'T02: complete (commits {BASE}..{HEAD}, review clean)',
      'T02: complete (commits {BASE}..{HEAD}, BUILD_STATUS={STATUS}, tests passing)']) {
      const res = run(r.repo, [...base, '--line', line, '--files', 'src/a.js']);
      assert.equal(res.status, 2, `${line}\n${res.output}`);
    }
    assert.equal(r.git('status', '--porcelain').stdout.includes('A '), false, 'nothing staged');
    const ok = run(r.repo, [...base, '--line', 'T02: complete (commits {BASE}..{HEAD}, BUILD_STATUS={STATUS}, review clean)', '--files', 'src/a.js']);
    assert.equal(ok.status, 0, ok.output);
  } finally {
    r.cleanup();
  }
});

test('batch-commit#017 a flag with no value is refused, never fed the next flag', () => {
  const r = h.makeRepo();
  try {
    write(r.repo, 'src/a.js', 'a\n');
    const res = run(r.repo, [...OK, '--partial', '--feature-id', 'F', '--subject', 's', '--files', 'src/a.js']);
    assert.equal(res.status, 2, res.output);
    assert.ok(res.stderr.includes('--partial needs a value'), res.stderr);
  } finally {
    r.cleanup();
  }
});

test('batch-commit#018 --no-change closes a task that changes no file with an empty commit, never a made-up edit', () => {
  const r = h.makeRepo();
  try {
    const base = [...OK, '--feature-id', 'F', '--task-id', 'T04', '--subject', 'chore: validate', '--ledger', LEDGER,
      '--line', 'T04: complete (commits {BASE}..{HEAD}, BUILD_STATUS={STATUS}, review clean)'];
    write(r.repo, 'a.js', 'a\n');
    r.git('add', 'a.js');
    r.git('commit', '-q', '-m', 'seed');
    const none = run(r.repo, [...base, '--files', 'a.js']);
    assert.equal(none.status, 1, none.output);
    assert.ok(none.stderr.includes('--no-change'), 'nothing staged points to --no-change');
    const withFiles = run(r.repo, [...base, '--no-change', '--files', 'a.js']);
    assert.equal(withFiles.status, 2, '--no-change takes no --files');
    const red = run(r.repo, [...base, '--no-change', '--expect-red', 'node -e "process.exit(1)"']);
    assert.equal(red.status, 2, '--no-change is no red phase');
    write(r.repo, 'b.js', 'b\n');
    r.git('add', 'b.js');
    const dirty = run(r.repo, [...base, '--no-change']);
    assert.equal(dirty.status, 1, 'a staged change beside --no-change is refused');
    r.git('reset', '-q');
    const res = run(r.repo, [...base, '--no-change']);
    assert.equal(res.status, 0, res.output);
    const kv = h.parseKV(res.stdout);
    assert.equal(r.git('show', '--name-only', '--format=', 'HEAD').stdout.trim(), '', 'the commit is empty');
    assert.match(r.git('log', '-1', '--format=%B').stdout, /^Task-Id: T04$/m);
    assert.ok(h.read(path.join(r.repo, LEDGER)).includes(`T04: complete (commits ${kv.BASE}..${kv.HEAD}, BUILD_STATUS=pass, review clean)`));
  } finally {
    r.cleanup();
  }
});

test('batch-commit#019 --no-change is never taken as a flag\'s value, and the refusal reason is the last line', () => {
  const r = h.makeRepo();
  try {
    write(r.repo, 'f.js', 'f\n');
    const before = r.git('rev-parse', 'HEAD').stdout.trim();
    for (const args of [['--verify', 'node -e "process.exit(0)"', '--partial', '--no-change', '--files', 'f.js'],
      ['--verify', 'node -e "process.exit(0)"', '--partial', '--no-change']]) {
      const res = run(r.repo, [...args.slice(0, 2), '--feature-id', 'F', '--subject', 's', ...args.slice(2)]);
      assert.equal(res.status, 2, res.output);
      assert.equal(res.stderr.trim().split('\n').pop(), 'REFUSED: --partial needs a value');
    }
    assert.equal(r.git('rev-parse', 'HEAD').stdout.trim(), before, 'no commit');
  } finally {
    r.cleanup();
  }
});

test('batch-commit#020 an area tests line needs a test file and never --no-change', () => {
  const r = h.makeRepo();
  try {
    write(r.repo, 'src/a.js', 'a\n');
    write(r.repo, 'test/a.test.js', "test('a', () => {});\ntest('b', () => {});\n");
    const line = ['--ledger', LEDGER, '--line', 'backend: tests ({ADDED} added, commits {BASE}..{HEAD}, BUILD_STATUS={STATUS})'];
    const base = [...OK, '--feature-id', 'F', '--task-id', 'backend', '--subject', 'test: backend', ...line];
    const empty = run(r.repo, [...base, '--no-change']);
    assert.equal(empty.status, 2, empty.output);
    assert.ok(empty.stderr.includes('never --no-change'), empty.stderr);
    const noTest = run(r.repo, [...base, '--files', 'src/a.js']);
    assert.equal(noTest.status, 2, 'a tests line with no test file is refused');
    const ok = run(r.repo, [...base, '--files', 'test/a.test.js']);
    assert.equal(ok.status, 0, ok.output);
  } finally {
    r.cleanup();
  }
});

test('batch-commit#021 a tests line counts its cases itself, a hand-written number is replaced, and none is a hard stop', () => {
  const r = h.makeRepo();
  try {
    write(r.repo, 'test/a.test.js', "it('x', () => {});\nit.each([1])('y', () => {});\n");
    write(r.repo, 'test/empty.test.js', '// nothing yet\n');
    const base = [...OK, '--feature-id', 'F', '--task-id', 'backend', '--subject', 'test: backend', '--ledger', LEDGER];
    const line = ['--line', 'backend: tests ({ADDED} added, commits {BASE}..{HEAD}, BUILD_STATUS={STATUS})'];
    const none = run(r.repo, [...base, ...line, '--files', 'test/empty.test.js']);
    assert.equal(none.status, 1, none.output);
    assert.ok(none.stderr.includes('hard stop'), none.stderr);
    r.git('reset', '-q');
    const ok = run(r.repo, [...base, ...line, '--files', 'test/a.test.js']);
    assert.equal(ok.status, 0, ok.output);
    assert.ok(h.read(path.join(r.repo, LEDGER)).includes('backend: tests (2 added,'), 'two cases counted');
    write(r.repo, 'test/b.test.js', "it('z', () => {});\n");
    const byHand = run(r.repo, [...base, '--line', 'backend: tests (5 added, commits {BASE}..{HEAD}, BUILD_STATUS={STATUS})', '--files', 'test/b.test.js']);
    assert.equal(byHand.status, 0, byHand.output);
    assert.ok(h.read(path.join(r.repo, LEDGER)).includes('backend: tests (1 added,'), 'a number written by hand is replaced by the count');
  } finally {
    r.cleanup();
  }
});

test('batch-commit#022 a T-TEST task is never closed with --no-change', () => {
  const r = h.makeRepo();
  try {
    const res = run(r.repo, [...OK, '--feature-id', 'F', '--task-id', 'T-TEST-02', '--subject', 'test: none', '--no-change']);
    assert.equal(res.status, 2, res.output);
    assert.ok(res.stderr.includes('contract test is a file'), res.stderr);
  } finally {
    r.cleanup();
  }
});

test('batch-commit#023 a T-TEST commit names a test for every spec case on its line', () => {
  const r = h.makeRepo();
  try {
    write(r.repo, 'tasks.md', '## TDD\n- [ ] T-TEST-01 Contract tests (C01, C02) — `tests/a.test.js`\n\n## Execution\n');
    write(r.repo, 'tests/a.test.js', "test('C01 accepts tags', () => {});\nprocess.exit(1);\n");
    const base = [...OK, '--feature-id', 'F', '--task-id', 'T-TEST-01', '--subject', 'test: red', '--tasks', 'tasks.md',
      '--expect-red', 'node tests/a.test.js', '--files', 'tests/a.test.js'];
    const short = run(r.repo, base);
    assert.equal(short.status, 2, short.output);
    assert.ok(short.stderr.includes('no test named C02'), short.stderr);
    write(r.repo, 'tests/a.test.js', "test('C01 C02 everything', () => {});\nprocess.exit(1);\n");
    const crowded = run(r.repo, base);
    assert.equal(crowded.status, 2, 'one test naming two cases is refused');
    assert.ok(crowded.stderr.includes('one test per case'), crowded.stderr);
    write(r.repo, 'tests/a.test.js', "// C02 is the string case\ntest('C01 accepts tags', () => {});\nprocess.exit(1);\n");
    assert.equal(run(r.repo, base).status, 2, 'an id in a comment is not a test');
    write(r.repo, 'tests/a.test.js', "test('C01 accepts tags', () => {});\ntest('C02 rejects a string', () => {});\nprocess.exit(1);\n");
    const ok = run(r.repo, base);
    assert.equal(ok.status, 0, ok.output);
  } finally {
    r.cleanup();
  }
});
