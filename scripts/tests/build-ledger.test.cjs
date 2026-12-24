'use strict';
// =============================================================================
// NATIVE PORT — build-ledger (F27, target F10's framwork/.codeadd/scripts/build-ledger.cjs)
// =============================================================================
// Ported one-for-one from framwork/.codeadd/scripts/tests/build-ledger.bats (17
// cases). Each `test(...)` keeps its old Bats case id in the title. The native
// entry is invoked with the SAME positional arguments and must preserve the
// KEY=VALUE contract, exit codes and on-disk format (Global Constraints:
// "Preserve public arguments, output fields and meaning, exit codes, persisted
// formats, defaults, and failure behavior").
//
// ⛔ RED IS EXPECTED: build-ledger.cjs does not exist yet. Every assertion below
//    states the contract F10 must satisfy, not merely that a file is missing.
//
// Run: node --test scripts/tests/build-ledger.test.cjs

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const h = require('./helpers.cjs');
const { DOCS_ROOT, DOCS_LAYOUT, DOC_SCHEMA_VERSION, docSchemaOf } = require(path.join(h.SCRIPTS_DIR, 'docs-root.cjs'));

/** A path under the docs root's features folder, as the commands pass it. */
const F = (sub) => `${DOCS_ROOT}/${DOCS_LAYOUT.features}/${sub}`;

const LEDGER = F('0003F-signup/build-ledger.md');
const FEATURE_ID = '0003F';
const PLAN_PATH = F('0003F-signup/plan.md');
const HEADER = `# Build ledger — feature: 0003F — plan: ${PLAN_PATH}`;

const abs = (repo, rel) => path.join(repo, rel);
// The ledger body, after the minimal frontmatter a created file starts with.
const FRONTMATTER = /^---\r?\n[\s\S]*?\r?\n---\r?\n\r?\n/;
const ledgerBody = (repo) => h.read(abs(repo, LEDGER)).replace(FRONTMATTER, '');
const ledgerLines = (repo) => ledgerBody(repo).split('\n');

test('build-ledger#001 L2.1: a missing ledger is created with its identity header', () => {
  const { repo, cleanup } = h.makeRepo();
  try {
    const res = h.runScript(
      'build-ledger',
      [LEDGER, 'T01: fix round 1/3 (2 addressed, 0 open; commits a1b2c3d..a1b2c3d)', FEATURE_ID, PLAN_PATH],
      { cwd: repo },
    );
    assert.equal(res.status, 0, res.output);
    const kv = h.parseKV(res.stdout);
    assert.equal(kv.LEDGER, LEDGER, 'LEDGER is the path exactly as given');
    assert.equal(kv.CREATED, 'true');
    assert.equal(kv.LINES, '1');
    const lines = ledgerLines(repo);
    assert.equal(lines[0], HEADER, 'line 1 is the identity header');
    assert.equal(lines[1], '', 'line 2 is the blank line under the header');
    assert.equal(lines[2], 'T01: fix round 1/3 (2 addressed, 0 open; commits a1b2c3d..a1b2c3d)');
  } finally {
    cleanup();
  }
});

test('build-ledger#002 L2.1: creating reports CREATED=true, appending reports CREATED=false', () => {
  const { repo, cleanup } = h.makeRepo();
  try {
    const first = h.runScript('build-ledger', [LEDGER, 'first', FEATURE_ID, PLAN_PATH], { cwd: repo });
    assert.equal(first.status, 0, first.output);
    assert.equal(h.parseKV(first.stdout).CREATED, 'true');

    const second = h.runScript('build-ledger', [LEDGER, 'second', FEATURE_ID, PLAN_PATH], { cwd: repo });
    assert.equal(second.status, 0, second.output);
    assert.equal(h.parseKV(second.stdout).CREATED, 'false');
  } finally {
    cleanup();
  }
});

test('build-ledger#003 L2.1: an existing ledger gains only the line — the header is written once', () => {
  const { repo, cleanup } = h.makeRepo();
  try {
    h.runScript('build-ledger', [LEDGER, 'T01: complete', FEATURE_ID, PLAN_PATH], { cwd: repo });
    h.runScript('build-ledger', [LEDGER, 'T02: fix round 1/3 (2 addressed, 0 open)', FEATURE_ID, PLAN_PATH], { cwd: repo });
    const res = h.runScript('build-ledger', [LEDGER, 'T02: complete', FEATURE_ID, PLAN_PATH], { cwd: repo });
    assert.equal(res.status, 0, res.output);
    const lines = ledgerLines(repo);
    assert.equal(lines.filter((l) => l.startsWith('# Build ledger')).length, 1, 'header written once');
    assert.equal(lines[0], HEADER);
    assert.equal(lines[2], 'T01: complete');
    assert.equal(lines[3], 'T02: fix round 1/3 (2 addressed, 0 open)');
    assert.equal(lines[4], 'T02: complete');
  } finally {
    cleanup();
  }
});

test('build-ledger#004 L2.1: the same line twice appends twice — it is a log, not a set', () => {
  const { repo, cleanup } = h.makeRepo();
  try {
    const line = 'T02: fix round 1/3 (1 addressed, 1 open)';
    h.runScript('build-ledger', [LEDGER, line, FEATURE_ID, PLAN_PATH], { cwd: repo });
    const res = h.runScript('build-ledger', [LEDGER, line, FEATURE_ID, PLAN_PATH], { cwd: repo });
    assert.equal(res.status, 0, res.output);
    const occurrences = ledgerLines(repo).filter((l) => l === line).length;
    assert.equal(occurrences, 2, 'duplicate rows are preserved, not de-duplicated');
    assert.equal(h.parseKV(res.stdout).LINES, '2');
  } finally {
    cleanup();
  }
});

test('build-ledger#005 L2.1: LINES counts entries, not the header or its blank line', () => {
  const { repo, cleanup } = h.makeRepo();
  try {
    h.runScript('build-ledger', [LEDGER, 'one', FEATURE_ID, 'p.md'], { cwd: repo });
    const res = h.runScript('build-ledger', [LEDGER, 'two', FEATURE_ID, 'p.md'], { cwd: repo });
    assert.equal(res.status, 0, res.output);
    assert.equal(h.parseKV(res.stdout).LINES, '2');
  } finally {
    cleanup();
  }
});

test('build-ledger#006 a line carrying backticks, %s and a leading dash is written verbatim', () => {
  const { repo, cleanup } = h.makeRepo();
  try {
    const line = 'Preflight: Ruling: T02 wins — 100% of `UserDto.name` uses %s — costs a rename in T05';
    const res = h.runScript('build-ledger', [LEDGER, line, FEATURE_ID, 'p.md'], { cwd: repo });
    assert.equal(res.status, 0, res.output);
    assert.equal(ledgerLines(repo)[2], line, 'the line is content, never a format string');
  } finally {
    cleanup();
  }
});

test('build-ledger#007 a line starting with a dash is an entry, not an option', () => {
  const { repo, cleanup } = h.makeRepo();
  try {
    const res = h.runScript('build-ledger', [LEDGER, '-n T03: minor (deferred): magic number', FEATURE_ID, 'p.md'], { cwd: repo });
    assert.equal(res.status, 0, res.output);
    assert.equal(ledgerLines(repo)[2], '-n T03: minor (deferred): magic number');
  } finally {
    cleanup();
  }
});

test('build-ledger#008 the parent directory is created when absent', () => {
  const { repo, cleanup } = h.makeRepo();
  try {
    const deep = F('0004F-epic/subfeatures/SF02-billing/build-ledger.md');
    const res = h.runScript(
      'build-ledger',
      [deep, 'T01: complete', '0004F', F('0004F-epic/subfeatures/SF02-billing/plan.md')],
      { cwd: repo },
    );
    assert.equal(res.status, 0, res.output);
    assert.equal(fs.existsSync(abs(repo, deep)), true, 'the parent directory was created');
  } finally {
    cleanup();
  }
});

test('build-ledger#009 FEATURE_ID and PLAN_PATH omitted: the header is derived from the ledger directory', () => {
  const { repo, cleanup } = h.makeRepo();
  try {
    const res = h.runScript('build-ledger', [LEDGER, 'T01: complete'], { cwd: repo });
    assert.equal(res.status, 0, res.output);
    assert.equal(
      ledgerLines(repo)[0],
      `# Build ledger — feature: 0003F-signup — plan: ${PLAN_PATH}`,
    );
  } finally {
    cleanup();
  }
});

test('build-ledger#010 identity arguments are ignored once the ledger exists — the header is never rewritten', () => {
  const { repo, cleanup } = h.makeRepo();
  try {
    h.runScript('build-ledger', [LEDGER, 'T01: complete', FEATURE_ID, PLAN_PATH], { cwd: repo });
    const res = h.runScript('build-ledger', [LEDGER, 'T02: complete', 'WRONG', 'wrong/path.md'], { cwd: repo });
    assert.equal(res.status, 0, res.output);
    const body = ledgerBody(repo);
    assert.equal(body.split('\n')[0], HEADER, 'creation-only identity');
    assert.equal(body.includes('WRONG'), false, 'a later identity argument is ignored');
  } finally {
    cleanup();
  }
});

test('build-ledger#011 misuse: no arguments -> exit 2', () => {
  const { repo, cleanup } = h.makeRepo();
  try {
    const res = h.runScript('build-ledger', [], { cwd: repo });
    assert.equal(res.status, 2, res.output);
  } finally {
    cleanup();
  }
});

test('build-ledger#012 misuse: one argument -> exit 2 and nothing written', () => {
  const { repo, cleanup } = h.makeRepo();
  try {
    const res = h.runScript('build-ledger', [LEDGER], { cwd: repo });
    assert.equal(res.status, 2, res.output);
    assert.equal(fs.existsSync(abs(repo, LEDGER)), false, 'misuse writes no ledger');
  } finally {
    cleanup();
  }
});

test('build-ledger#013 misuse: five arguments -> exit 2', () => {
  const { repo, cleanup } = h.makeRepo();
  try {
    const res = h.runScript('build-ledger', [LEDGER, 'line', FEATURE_ID, 'p.md', 'extra'], { cwd: repo });
    assert.equal(res.status, 2, res.output);
  } finally {
    cleanup();
  }
});

test('build-ledger#014 misuse: an empty LEDGER_FILE -> exit 2', () => {
  const { repo, cleanup } = h.makeRepo();
  try {
    const res = h.runScript('build-ledger', ['', 'T01: complete'], { cwd: repo });
    assert.equal(res.status, 2, res.output);
  } finally {
    cleanup();
  }
});

test('build-ledger#015 misuse: an empty LINE -> exit 2, and no blank entry is appended', () => {
  const { repo, cleanup } = h.makeRepo();
  try {
    h.runScript('build-ledger', [LEDGER, 'T01: complete', FEATURE_ID, 'p.md'], { cwd: repo });
    const before = (h.read(abs(repo, LEDGER)).match(/\n/g) || []).length;
    const res = h.runScript('build-ledger', [LEDGER, ''], { cwd: repo });
    assert.equal(res.status, 2, res.output);
    const after = (h.read(abs(repo, LEDGER)).match(/\n/g) || []).length;
    assert.equal(after, before, 'a blank row must not enter an append-only log');
  } finally {
    cleanup();
  }
});

test('build-ledger#016 misuse: a LINE carrying a newline -> exit 2 (one line per event)', () => {
  const { repo, cleanup } = h.makeRepo();
  try {
    const res = h.runScript('build-ledger', [LEDGER, 'T02: fix round 1/3\nT02: complete', FEATURE_ID, 'p.md'], { cwd: repo });
    assert.equal(res.status, 2, res.output);
    assert.equal(fs.existsSync(abs(repo, LEDGER)), false, 'a multi-line event is refused before any write');
  } finally {
    cleanup();
  }
});

test('build-ledger#017 misuse prints a usage line to stderr, never a LEDGER= line', () => {
  const { repo, cleanup } = h.makeRepo();
  try {
    const res = h.runScript('build-ledger', [LEDGER], { cwd: repo });
    assert.equal(res.status, 2, res.output);
    assert.ok(res.stderr.includes('Usage:'), 'usage goes to stderr');
    assert.equal(res.stdout.includes('LEDGER='), false, 'no partial contract on misuse');
  } finally {
    cleanup();
  }
});

// Extra contract case (not a Bats row): F10's header promises "exit 1 only when
// the filesystem refuses the write". Pointing LEDGER_FILE at an existing
// directory makes the create-write fail portably on Windows and POSIX alike.
test('build-ledger:EXTRA a refused write exits 1 with ERROR= and no LEDGER= contract', () => {
  const { repo, cleanup } = h.makeRepo();
  try {
    fs.mkdirSync(abs(repo, LEDGER), { recursive: true });
    const res = h.runScript('build-ledger', [LEDGER, 'T01: complete', FEATURE_ID, PLAN_PATH], { cwd: repo });
    assert.equal(res.status, 1, res.output);
    assert.ok(res.output.includes('ERROR='), 'a refused write is loud');
    assert.equal(res.stdout.includes('LEDGER='), false, 'no success contract when the ruling did not land');
  } finally {
    cleanup();
  }
});

// Plan 0049B — a Final review: line outside the grammar is refused at the write.
test('build-ledger#018 a bare Final review verdict gets the review number from the script', () => {
  // The caller writes the verdict bare; the script names the highest review-NNN.md (000 when none),
  // so a build cannot cite a review that does not exist.
  const { repo, cleanup } = h.makeRepo();
  try {
    const res = h.runScript('build-ledger', [LEDGER, 'Final review: passed', FEATURE_ID, PLAN_PATH], { cwd: repo });
    assert.equal(res.status, 0, res.output);
    assert.ok(ledgerLines(repo).includes('Final review: passed (after review-000)'), res.output);
    fs.writeFileSync(abs(repo, F('0003F-signup/review-002.md')), '# review\n');
    const again = h.runScript('build-ledger', [LEDGER, 'Final review: ruled 1', FEATURE_ID, PLAN_PATH], { cwd: repo });
    assert.equal(again.status, 0, again.output);
    assert.ok(ledgerLines(repo).includes('Final review: ruled 1 (after review-002)'), again.output);
  } finally {
    cleanup();
  }
});

test('build-ledger#018b a verdict naming a review other than the highest exits 2 and writes nothing', () => {
  const { repo, cleanup } = h.makeRepo();
  try {
    const res = h.runScript('build-ledger', [LEDGER, 'Final review: passed (after review-001)', FEATURE_ID, PLAN_PATH], { cwd: repo });
    assert.equal(res.status, 2, res.output);
    assert.ok(res.stderr.includes('Expected (after review-000)'), res.stderr);
    assert.equal(res.stdout.includes('LEDGER='), false, 'no success contract on a refused line');
    assert.equal(fs.existsSync(abs(repo, LEDGER)), false, 'the ledger file is not created');
  } finally {
    cleanup();
  }
});

test('build-ledger#018c a subfeature ledger counts the reviews at the epic root', () => {
  const { repo, cleanup } = h.makeRepo();
  try {
    const sfLedger = F('0010F-epic/subfeatures/SF01-auth/build-ledger.md');
    fs.mkdirSync(abs(repo, F('0010F-epic/subfeatures/SF01-auth')), { recursive: true });
    fs.writeFileSync(abs(repo, F('0010F-epic/review-004.md')), '# review\n');
    const res = h.runScript('build-ledger', [sfLedger, 'Final review: passed'], { cwd: repo });
    assert.equal(res.status, 0, res.output);
    assert.ok(h.read(abs(repo, sfLedger)).includes('Final review: passed (after review-004)'));
  } finally {
    cleanup();
  }
});

test('build-ledger#019 0049B L1.5: a wrong verdict word or trailing text exits 2', () => {
  const { repo, cleanup } = h.makeRepo();
  try {
    for (const line of ['Final review: ok (after review-001)', 'Final review: passed (after review-001) extra']) {
      const res = h.runScript('build-ledger', [LEDGER, line, FEATURE_ID, PLAN_PATH], { cwd: repo });
      assert.equal(res.status, 2, `${line}\n${res.output}`);
    }
  } finally {
    cleanup();
  }
});

test('build-ledger#020 0049B L1.6: well-formed Final review lines and Final review head are appended', () => {
  const { repo, cleanup } = h.makeRepo();
  try {
    const steps = [
      ['Final review: passed (after review-000)', null],
      ['Final review: ruled 2 (after review-003)', 'review-003.md'],
      ['Final review: blocked 1 (after review-012)', 'review-012.md'],
      ['Final review head: abc123', null],
    ];
    for (const [line, review] of steps) {
      if (review) fs.writeFileSync(abs(repo, F(`0003F-signup/${review}`)), '# review\n');
      const res = h.runScript('build-ledger', [LEDGER, line, FEATURE_ID, PLAN_PATH], { cwd: repo });
      assert.equal(res.status, 0, `${line}\n${res.output}`);
      assert.ok(ledgerLines(repo).includes(line), `${line} appended`);
    }
  } finally {
    cleanup();
  }
});

test('build-ledger#012 a created ledger starts with type + schema frontmatter from DOC_SCHEMA_VERSION', () => {
  const { repo, cleanup } = h.makeRepo();
  try {
    h.runScript('build-ledger', [LEDGER, 'T01: complete', FEATURE_ID, PLAN_PATH], { cwd: repo });
    const text = h.read(abs(repo, LEDGER));
    assert.ok(text.startsWith(`---\ntype: build-ledger\nschema: ${DOC_SCHEMA_VERSION}\n---\n`), text.slice(0, 80));
    assert.equal(docSchemaOf(text), DOC_SCHEMA_VERSION);
  } finally {
    cleanup();
  }
});

test('build-ledger#013 appending never rewrites an existing ledger — a legacy one stays without frontmatter', () => {
  const { repo, cleanup } = h.makeRepo();
  try {
    const legacy = `# Build ledger — feature: 0003F — plan: ${PLAN_PATH}\n\nT01: complete\n`;
    h.write(abs(repo, LEDGER), legacy);
    const res = h.runScript('build-ledger', [LEDGER, 'T02: complete', FEATURE_ID, PLAN_PATH], { cwd: repo });
    assert.equal(res.status, 0, res.output);
    assert.equal(h.read(abs(repo, LEDGER)), `${legacy}T02: complete\n`);
    assert.equal(docSchemaOf(h.read(abs(repo, LEDGER))), 0);
    assert.equal(h.parseKV(res.stdout).LINES, '2');
  } finally {
    cleanup();
  }
});

test('build-ledger#014 LINES counts entries only, frontmatter excluded', () => {
  const { repo, cleanup } = h.makeRepo();
  try {
    h.runScript('build-ledger', [LEDGER, 'one', FEATURE_ID, PLAN_PATH], { cwd: repo });
    const res = h.runScript('build-ledger', [LEDGER, 'two', FEATURE_ID, PLAN_PATH], { cwd: repo });
    assert.equal(h.parseKV(res.stdout).LINES, '2');
  } finally {
    cleanup();
  }
});

test('build-ledger#021 --lines appends every line of a step in one call, in order', () => {
  const { repo, cleanup } = h.makeRepo();
  try {
    const lines = [
      'T01: fix round 1/3 (1 addressed, 0 open; commits a1b2c3d..b2c3d4e)',
      'T01: minor (deferred): magic number in retry loop',
      '-n T01: minor (deferred): a leading dash is still an entry',
    ];
    const res = h.runScript('build-ledger', [LEDGER, '--lines', ...lines], { cwd: repo });
    assert.equal(res.status, 0, res.output);
    const kv = h.parseKV(res.stdout);
    assert.equal(kv.LEDGER, LEDGER);
    assert.equal(kv.CREATED, 'true');
    assert.equal(kv.LINES, '3');
    assert.equal(kv.APPENDED, '3');
    const body = ledgerLines(repo);
    assert.equal(body[0], `# Build ledger — feature: 0003F-signup — plan: ${F('0003F-signup')}/plan.md`, 'identity derived from the directory');
    assert.deepEqual(body.slice(2, 5), lines);

    const again = h.runScript('build-ledger', [LEDGER, '--lines', 'T02: complete'], { cwd: repo });
    assert.equal(again.status, 0, again.output);
    assert.equal(h.parseKV(again.stdout).CREATED, 'false');
    assert.equal(h.parseKV(again.stdout).LINES, '4');
  } finally {
    cleanup();
  }
});

test('build-ledger#022 --lines with one bad line exits 2 and writes none of them', () => {
  const { repo, cleanup } = h.makeRepo();
  try {
    for (const bad of ['', 'two\nlines', 'Final review: ok', 'Final review: passed (after review-007)']) {
      const res = h.runScript('build-ledger', [LEDGER, '--lines', 'T01: complete', bad, 'T02: complete'], { cwd: repo });
      assert.equal(res.status, 2, `${JSON.stringify(bad)}\n${res.output}`);
      assert.equal(res.stdout.includes('LEDGER='), false, 'no success contract');
      assert.equal(fs.existsSync(abs(repo, LEDGER)), false, 'nothing written, not even the good lines');
    }
    const none = h.runScript('build-ledger', [LEDGER, '--lines'], { cwd: repo });
    assert.equal(none.status, 2, '--lines with no line is misuse');
  } finally {
    cleanup();
  }
});

test('build-ledger#023 --lines completes a bare Final review and keeps its head line after it', () => {
  const { repo, cleanup } = h.makeRepo();
  try {
    fs.mkdirSync(abs(repo, F('0003F-signup')), { recursive: true });
    fs.writeFileSync(abs(repo, F('0003F-signup/review-002.md')), '# review\n');
    const res = h.runScript('build-ledger', [LEDGER, '--lines', 'Final review: ruled 1', 'Final review head: abc123'], { cwd: repo });
    assert.equal(res.status, 0, res.output);
    const body = ledgerLines(repo);
    assert.deepEqual(body.slice(2, 4), ['Final review: ruled 1 (after review-002)', 'Final review head: abc123']);
  } finally {
    cleanup();
  }
});

test('build-ledger#024 a task\'s complete line needs commits that carry its Task-Id', () => {
  const r = h.makeRepo();
  try {
    const base = r.git('rev-parse', 'HEAD').stdout.trim();
    fs.writeFileSync(path.join(r.repo, 'a.js'), 'a\n');
    r.git('add', 'a.js');
    r.git('commit', '-q', '-m', 'feat: a', '-m', 'Task-Id: T02', '-m', 'Feature-Id: F');
    const head = r.git('rev-parse', 'HEAD').stdout.trim();
    for (const line of [
      `T03: complete (commits ${base}..${head}, BUILD_STATUS=pass)`,
      `T02: complete (commits ${head}..${head}, BUILD_STATUS=pass)`,
      'T02: complete (commits 1234567..89abcde, BUILD_STATUS=pass)',
    ]) {
      const res = h.runScript('build-ledger', [LEDGER, '--lines', 'Ruling: x', line], { cwd: r.repo });
      assert.equal(res.status, 2, `${line}\n${res.output}`);
      assert.ok(res.stderr.includes('Only batch-commit.cjs closes a task'), res.stderr);
      assert.equal(fs.existsSync(abs(r.repo, LEDGER)), false, 'nothing written, not even the other line');
    }
    const test = h.runScript('build-ledger', [LEDGER, `T-TEST-01: complete (commits ${base}..${head}, BUILD_STATUS=red)`], { cwd: r.repo });
    assert.equal(test.status, 2, 'a TDD test task\'s complete line is checked too');
    assert.ok(test.stderr.includes('Task-Id: T-TEST-01'), test.stderr);
    const ok = h.runScript('build-ledger', [LEDGER, `T02: complete (commits ${base}..${head}, BUILD_STATUS=pass)`], { cwd: r.repo });
    assert.equal(ok.status, 0, ok.output);
    assert.ok(ledgerLines(r.repo).includes(`T02: complete (commits ${base}..${head}, BUILD_STATUS=pass)`));
  } finally {
    r.cleanup();
  }
});

test('build-ledger#025 a Publish answer needs an earlier Publish asked line, never in the same call', () => {
  const r = h.makeRepo();
  try {
    const at = (args) => h.runScript('build-ledger', [LEDGER, ...args], { cwd: r.repo });
    const early = at(['Publish: declined — local merge']);
    assert.equal(early.status, 2, 'an answer with no question is refused');
    assert.ok(early.stderr.includes('Publish asked:'), early.stderr);
    assert.equal(fs.existsSync(abs(r.repo, LEDGER)), false, 'nothing written');
    const both = at(['--lines', 'Publish asked: push feat/x and open a PR', 'Publish: declined — local merge']);
    assert.equal(both.status, 2, 'question and answer in one call are refused');
    assert.equal(fs.existsSync(abs(r.repo, LEDGER)), false, 'nothing written');
    assert.equal(at(['Publish: on-main — nothing offered']).status, 0, 'on-main asks nothing');
    assert.equal(at(['Publish asked: push feat/x and open a PR']).status, 0);
    assert.equal(at(['Publish: declined — local merge']).status, 0, 'the answer after its question lands');
    assert.equal(at(['Publish: pr-opened https://example.com/pull/1']).status, 2, 'a second answer needs a new question');
    assert.equal(at(['Publish: pr-updated https://example.com/pull/1']).status, 0, 'pr-updated asks nothing');
    assert.deepEqual(ledgerLines(r.repo).filter((l) => l.startsWith('Publish')), [
      'Publish: on-main — nothing offered',
      'Publish asked: push feat/x and open a PR',
      'Publish: declined — local merge',
      'Publish: pr-updated https://example.com/pull/1',
    ]);
  } finally {
    r.cleanup();
  }
});

test('build-ledger#026 an area tests line needs commits carrying the area Task-Id, and comes before validated in a TDD build', () => {
  const r = h.makeRepo();
  try {
    const at = (args) => h.runScript('build-ledger', [LEDGER, ...args], { cwd: r.repo });
    const base = r.git('rev-parse', 'HEAD').stdout.trim();
    fs.writeFileSync(path.join(r.repo, 'a.js'), 'a\n');
    r.git('add', 'a.js');
    r.git('commit', '-q', '-m', 'test: red', '-m', 'Task-Id: T-TEST-01', '-m', 'Feature-Id: F');
    const red = r.git('rev-parse', 'HEAD').stdout.trim();
    fs.writeFileSync(path.join(r.repo, 'b.js'), 'b\n');
    r.git('add', 'b.js');
    r.git('commit', '-q', '-m', 'test: area', '-m', 'Task-Id: backend', '-m', 'Feature-Id: F');
    const head = r.git('rev-parse', 'HEAD').stdout.trim();
    fs.mkdirSync(path.dirname(abs(r.repo, LEDGER)), { recursive: true });
    fs.writeFileSync(path.join(path.dirname(abs(r.repo, LEDGER)), 'tasks.md'), '## TDD\n\n- [ ] T-TEST-01 Contract test — `t.js`\n\n## Execution\n');

    const byHand = at([`backend: tests (17 added, commits ${base}..${red}, BUILD_STATUS=pass)`]);
    assert.equal(byHand.status, 2, 'another task\'s commits cannot prove the area tests');
    assert.ok(byHand.stderr.includes('Task-Id: backend'), byHand.stderr);
    assert.equal(at(['backend: tests (17 added)']).status, 2, 'a tests line needs its range');

    const early = at([`backend: validated (commits ${base}..${head}, 0 violations, SPEC_STATUS=complete)`]);
    assert.equal(early.status, 2, 'validated before tests is refused in a TDD build');
    assert.ok(early.stderr.includes('@test-agent'), early.stderr);

    assert.equal(at([`backend: tests (3 added, commits ${red}..${head}, BUILD_STATUS=pass)`]).status, 0);
    const early2 = at([`backend: validated (commits ${base}..${red}, 0 violations, SPEC_STATUS=complete)`]);
    assert.equal(early2.status, 2, 'a validator range that ends before the tests commit is refused');
    assert.ok(early2.stderr.includes('review-package.cjs'), early2.stderr);
    const noPackage = at([`backend: validated (commits ${base}..${head}, 0 violations, SPEC_STATUS=complete)`]);
    assert.equal(noPackage.status, 2, 'a validated range with no review package is refused');
    assert.ok(noPackage.stderr.includes('no review package'), noPackage.stderr);
    const short = (ref) => r.git('rev-parse', '--short', ref).stdout.trim();
    const build = path.join(path.dirname(abs(r.repo, LEDGER)), '_build');
    fs.mkdirSync(build, { recursive: true });
    fs.writeFileSync(path.join(build, `review-package-${short(base)}-${short(head)}.md`), 'package\n');
    assert.equal(at([`backend: validated (commits ${base}..HEAD, 0 violations, SPEC_STATUS=complete)`]).status, 0, 'HEAD resolves to the hash');
    assert.ok(ledgerLines(r.repo).includes(`backend: validated (commits ${base}..${short(head)}, 0 violations, SPEC_STATUS=complete)`));
  } finally {
    r.cleanup();
  }
});
