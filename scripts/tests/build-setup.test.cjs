'use strict';
// =============================================================================
// build-setup.test.cjs — native port of framwork/.codeadd/scripts/tests/
// build-setup.bats (22 cases, build-setup#001…#022). Target entry:
// framwork/.codeadd/scripts/build-setup.cjs.
//
// Exit codes from the header:
//   0 success / 2 feature dir not found|ambiguous / 3 invalid branch or
//   slug != dirname / 4 no verifiable main / 5 dirty tracked tree (in-place
//   only, and only when a checkout will happen).
//
// Run: node --test scripts/tests/build-setup.test.cjs

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const h = require('./helpers.cjs');
const { DOCS_ROOT, DOCS_LAYOUT } = require(path.join(h.SCRIPTS_DIR, 'docs-root.cjs'));
const buildSetup = require(path.join(h.SCRIPTS_DIR, 'build-setup.cjs'));

const DOCS_SEGMENTS = DOCS_ROOT.split('/');

function has(res, needle) {
  assert.ok(
    res.output.includes(needle),
    `expected output to include ${JSON.stringify(needle)}\n--- status ${res.status} ---\n${res.output}`,
  );
}

function hasNot(res, needle) {
  assert.ok(
    !res.output.includes(needle),
    `expected output NOT to include ${JSON.stringify(needle)}\n--- status ${res.status} ---\n${res.output}`,
  );
}

function repo(t) {
  const r = h.makeRepo({ prefix: 'codeadd-bset-' });
  t.after(r.cleanup);
  return r;
}

const run = (r, args) => h.runScript('build-setup', args, { cwd: r.repo });

test('build-setup refuses a branch checked out elsewhere without reporting success', (t) => {
  const r = repo(t);
  makeFeature(r, '0001F-test', 'feature/0001F-test');
  assert.equal(r.git('worktree', 'add', '-b', 'feature/0001F-test', path.join(r.base, 'other')).status, 0);
  const res = run(r, ['0001F']);
  assert.notEqual(res.status, 0, res.output);
  assert.doesNotMatch(res.stdout, /STATE:/);
  assert.equal(r.git('branch', '--show-current').stdout.trim(), 'main');
});

test('build-setup does not copy docs into an occupied unregistered worktree destination', (t) => {
  const r = repo(t);
  makeFeature(r, '0001F-test', 'feature/0001F-test');
  const dest = path.join(r.repo, '.worktrees', '0001F-test');
  h.write(path.join(dest, 'personal.txt'), 'preserve');
  const res = run(r, ['0001F', '--worktree']);
  assert.notEqual(res.status, 0, res.output);
  assert.equal(h.read(path.join(dest, 'personal.txt')), 'preserve');
  assert.equal(fs.existsSync(path.join(dest, ...DOCS_SEGMENTS)), false);
  assert.doesNotMatch(res.stdout, /STATE:/);
});

/** <docs root>/features/<dir>/about.md with optional `branch:` frontmatter. */
function makeFeature(r, dir, branch = '') {
  let body = `---\nid: ${dir}\n`;
  if (branch) body += `branch: ${branch}\n`;
  body += '---\n# about\n';
  h.write(path.join(r.repo, ...DOCS_SEGMENTS, DOCS_LAYOUT.features, dir, 'about.md'), body);
}

/** A tracked file is committed once, then modified. */
function dirtyTracked(r) {
  h.write(path.join(r.repo, 'tracked.txt'), 'tracked\n');
  r.git('add', 'tracked.txt');
  r.git('commit', '-m', 'add tracked', '-q');
  h.write(path.join(r.repo, 'tracked.txt'), 'tracked\nmodified\n');
}

// ─── FEATURE_DIR resolution ──────────────────────────────────────────

test('build-setup#001 resolves feature dir by ID (glob)', (t) => {
  const r = repo(t);
  makeFeature(r, '0042F-auth-system', 'feature/0042F-auth-system');
  const res = run(r, ['0042F']);
  assert.equal(res.status, 0);
  has(res, 'BRANCH:feature/0042F-auth-system');
});

test('build-setup#002 resolves feature dir by full slug', (t) => {
  const r = repo(t);
  makeFeature(r, '0042F-auth-system', 'feature/0042F-auth-system');
  const res = run(r, ['0042F-auth-system']);
  assert.equal(res.status, 0);
  has(res, 'BRANCH:feature/0042F-auth-system');
});

test('build-setup#003 not-found feature dir exits 2 with stderr', (t) => {
  const r = repo(t);
  fs.mkdirSync(path.join(r.repo, ...DOCS_SEGMENTS), { recursive: true });
  const res = run(r, ['9999F']);
  assert.equal(res.status, 2);
  has(res, '9999F');
  assert.match(res.stderr, /no feature docs match/);
});

test('build-setup#004 ambiguous ID glob exits 2 and lists matches', (t) => {
  const r = repo(t);
  makeFeature(r, '0042F-auth-one', 'feature/0042F-auth-one');
  makeFeature(r, '0042F-auth-two', 'feature/0042F-auth-two');
  const res = run(r, ['0042F']);
  assert.equal(res.status, 2);
  has(res, '0042F-auth-one');
  has(res, '0042F-auth-two');
});

// ─── branch: reading + legacy fallback ───────────────────────────────

test('build-setup#005 reads branch: from about.md frontmatter', (t) => {
  const r = repo(t);
  makeFeature(r, '0007F-billing', 'feature/0007F-billing');
  const res = run(r, ['0007F']);
  assert.equal(res.status, 0);
  has(res, 'BRANCH:feature/0007F-billing');
  hasNot(res, 'DERIVED:true');
});

test('build-setup#006 legacy docs without branch: derive from ID letter (F->feature)', (t) => {
  const r = repo(t);
  makeFeature(r, '0011F-legacy');
  const res = run(r, ['0011F']);
  assert.equal(res.status, 0);
  has(res, 'BRANCH:feature/0011F-legacy');
  has(res, 'DERIVED:true');
});

test('build-setup#007 legacy hotfix docs derive H->hotfix', (t) => {
  const r = repo(t);
  makeFeature(r, '0011H-legacy-fix');
  const res = run(r, ['0011H']);
  assert.equal(res.status, 0);
  has(res, 'BRANCH:hotfix/0011H-legacy-fix');
  has(res, 'DERIVED:true');
});

// ─── Validation (Hard Invariant) ─────────────────────────────────────

test('build-setup#008 invalid branch: format exits 3', (t) => {
  const r = repo(t);
  makeFeature(r, '0042F-auth', 'not-a-valid-branch');
  const res = run(r, ['0042F']);
  assert.equal(res.status, 3);
  assert.match(res.stderr, /invalid branch value/);
});

test('build-setup#009 branch slug not equal to dirname exits 3', (t) => {
  const r = repo(t);
  makeFeature(r, '0042F-auth', 'feature/0042F-different');
  const res = run(r, ['0042F']);
  assert.equal(res.status, 3);
  assert.match(res.stderr, /Hard Invariant/);
});

// ─── Idempotent create-or-checkout ───────────────────────────────────

test('build-setup#010 creates new branch (STATE:created)', (t) => {
  const r = repo(t);
  makeFeature(r, '0042F-auth', 'feature/0042F-auth');
  const res = run(r, ['0042F']);
  assert.equal(res.status, 0);
  has(res, 'STATE:created');
  has(res, 'MODE:in-place');
  assert.equal(r.git('branch', '--show-current').stdout.trim(), 'feature/0042F-auth');
});

test('build-setup#011 checks out existing branch (STATE:existing)', (t) => {
  const r = repo(t);
  makeFeature(r, '0042F-auth', 'feature/0042F-auth');
  r.git('branch', 'feature/0042F-auth');
  const res = run(r, ['0042F']);
  assert.equal(res.status, 0);
  has(res, 'STATE:existing');
});

test('build-setup#012 already on target branch (STATE:current)', (t) => {
  const r = repo(t);
  makeFeature(r, '0042F-auth', 'feature/0042F-auth');
  r.git('checkout', '-b', 'feature/0042F-auth', '-q');
  const res = run(r, ['0042F']);
  assert.equal(res.status, 0);
  has(res, 'STATE:current');
});

// ─── Dirty-tree guard (in-place only) ────────────────────────────────

test('build-setup#013 dirty tracked tree exits 5', (t) => {
  const r = repo(t);
  makeFeature(r, '0042F-auth', 'feature/0042F-auth');
  dirtyTracked(r);
  const res = run(r, ['0042F']);
  assert.equal(res.status, 5);
  assert.match(res.stderr, /tracked modifications/);
});

test('build-setup#014 dirty tracked tree on the target branch is allowed (resume)', (t) => {
  const r = repo(t);
  makeFeature(r, '0042F-auth', 'feature/0042F-auth');
  dirtyTracked(r);
  r.git('checkout', '-b', 'feature/0042F-auth', '-q');
  const res = run(r, ['0042F']);
  assert.equal(res.status, 0);
  has(res, 'STATE:current');
});

test('build-setup#015 untracked-only tree is allowed', (t) => {
  const r = repo(t);
  makeFeature(r, '0042F-auth', 'feature/0042F-auth');
  h.write(path.join(r.repo, 'untracked.txt'), 'untracked\n');
  const res = run(r, ['0042F']);
  assert.equal(res.status, 0);
  has(res, 'STATE:created');
});

// ─── Base resolution ─────────────────────────────────────────────────

test('build-setup#016 no verifiable main exits 4', (t) => {
  const r = repo(t);
  makeFeature(r, '0042F-auth', 'feature/0042F-auth');
  r.git('branch', '-m', 'develop');
  const res = run(r, ['0042F']);
  assert.equal(res.status, 4);
  assert.match(res.stderr, /no verifiable main branch/);
});

// ─── Worktree mode ───────────────────────────────────────────────────

test('build-setup#017 worktree mode adds worktree and prints WORKTREE', (t) => {
  const r = repo(t);
  makeFeature(r, '0042F-auth', 'feature/0042F-auth');
  const res = run(r, ['0042F', '--worktree']);
  assert.equal(res.status, 0);
  has(res, 'MODE:worktree');
  has(res, 'WORKTREE:');
  assert.ok(fs.existsSync(path.join(r.repo, '.worktrees', '0042F-auth')), 'worktree dir exists');
});

test('build-setup#018 worktree mode appends .worktrees/ to .gitignore', (t) => {
  const r = repo(t);
  makeFeature(r, '0042F-auth', 'feature/0042F-auth');
  const res = run(r, ['0042F', '--worktree']);
  assert.equal(res.status, 0);
  assert.ok(h.read(path.join(r.repo, '.gitignore')).includes('.worktrees/'));
});

test('build-setup#019 worktree mode links the docs root and copies no feature docs', (t) => {
  const p = h.makeProject();
  t.after(p.cleanup);
  h.write(path.join(p.docs, DOCS_LAYOUT.features, '0042F-auth', 'about.md'), '---\nbranch: feature/0042F-auth\n---\n# about\n');
  const res = h.runScript('build-setup', ['0042F', '--worktree'], { cwd: p.repo });
  assert.equal(res.status, 0, res.output);
  const wtDocs = path.join(p.repo, '.worktrees', '0042F-auth', ...DOCS_SEGMENTS);
  assert.ok(fs.existsSync(path.join(wtDocs, DOCS_LAYOUT.features, '0042F-auth', 'about.md')), 'feature docs reachable in the worktree');
});

test('build-setup#027 --worktree links the code worktree docs root to the primary one, never copies it (L2.3)', (t) => {
  const p = h.makeProject();
  t.after(p.cleanup);
  h.write(path.join(p.docs, DOCS_LAYOUT.features, '0042F-auth', 'about.md'), '---\nbranch: feature/0042F-auth\n---\n# about\n');
  // The installed framework is gitignored, exactly as the CLI leaves it.
  h.write(path.join(p.repo, '.gitignore'), ADD_BLOCK);
  p.git('add', '.gitignore');
  p.git('commit', '-m', 'ignore installed', '-q');
  h.write(path.join(p.repo, '.codeadd', 'manifest.json'), '{"installed":true}\n');

  const res = h.runScript('build-setup', ['0042F', '--worktree'], { cwd: p.repo });
  assert.equal(res.status, 0, res.output);
  has(res, 'DOCS=linked\n');
  const lines = res.stdout.trim().split('\n');
  assert.match(lines[lines.length - 1], /^BRANCH:/, 'BRANCH: stays the last stdout line');

  const wt = path.join(p.repo, '.worktrees', '0042F-auth');
  const link = path.join(wt, ...DOCS_SEGMENTS);
  // A link to the primary's docs worktree — not a copy of it.
  assert.equal(fs.lstatSync(link).isSymbolicLink(), true, 'the docs root of the code worktree is a link');
  assert.equal(fs.realpathSync(link), fs.realpathSync(p.docs));

  // A file written through the link appears in the primary's docs worktree.
  h.write(path.join(link, DOCS_LAYOUT.features, '0042F-auth', 'plan.md'), '# plan\n');
  assert.equal(h.read(path.join(p.docs, DOCS_LAYOUT.features, '0042F-auth', 'plan.md')), '# plan\n');

  // The other installed files still arrive, and the docs root is not among them.
  has(res, 'COPIED=.codeadd\n');
  assert.equal(h.read(path.join(wt, '.codeadd', 'manifest.json')), '{"installed":true}\n');
});

test('build-setup#028 copyInstalled excludes the docs root and still copies other installed files (D8)', (t) => {
  const r = repo(t);
  h.write(path.join(r.repo, '.gitignore'), ADD_BLOCK);
  r.git('add', '.gitignore');
  r.git('commit', '-m', 'ignore installed', '-q');
  // A plain directory with files: git lists each one, so nothing but the exclusion keeps them out.
  h.write(path.join(r.repo, ...DOCS_SEGMENTS, DOCS_LAYOUT.features, '0042F-auth', 'about.md'), '# about\n');
  h.write(path.join(r.repo, '.codeadd', 'manifest.json'), '{"installed":true}\n');
  const dest = path.join(r.base, 'dest');
  fs.mkdirSync(dest);
  const copied = buildSetup.copyInstalled(r.repo, dest);
  assert.deepEqual(copied, ['.codeadd']);
  assert.equal(h.read(path.join(dest, '.codeadd', 'manifest.json')), '{"installed":true}\n');
  assert.equal(fs.existsSync(path.join(dest, ...DOCS_SEGMENTS)), false, 'the docs root was not copied');
});

test('build-setup#029 an absent docs root is an explicit DOCS_ROOT_MISSING failure, exit 2', (t) => {
  const r = repo(t);
  const res = run(r, ['0042F']);
  assert.equal(res.status, 2, res.output);
  assert.match(res.stderr, /DOCS_ROOT_MISSING/);
});

test('build-setup#020 worktree mode does not run dirty-tree guard', (t) => {
  const r = repo(t);
  makeFeature(r, '0042F-auth', 'feature/0042F-auth');
  dirtyTracked(r);
  const res = run(r, ['0042F', '--worktree']);
  assert.equal(res.status, 0);
  has(res, 'MODE:worktree');
});

test('build-setup#021 worktree mode over a pre-existing branch reports STATE:existing', (t) => {
  const r = repo(t);
  makeFeature(r, '0042F-auth', 'feature/0042F-auth');
  r.git('branch', 'feature/0042F-auth');
  const res = run(r, ['0042F', '--worktree']);
  assert.equal(res.status, 0);
  has(res, 'MODE:worktree');
  has(res, 'STATE:existing');
  assert.ok(fs.existsSync(path.join(r.repo, '.worktrees', '0042F-auth')), 'worktree dir exists');
});

test('build-setup#022 worktree idempotency (STATE:current when already registered)', (t) => {
  const r = repo(t);
  makeFeature(r, '0042F-auth', 'feature/0042F-auth');
  const first = run(r, ['0042F', '--worktree']);
  assert.equal(first.status, 0);
  const second = run(r, ['0042F', '--worktree']);
  assert.equal(second.status, 0);
  has(second, 'STATE:current');
});

// ─── Installed framework carried into a new worktree (ticket 0058B) ───────

const ADD_BLOCK = [
  '# ADD - managed by code-addiction',
  '.codeadd/*',
  '!.codeadd/board.json',
  '.claude/',
  '.tracked-only/',
  '# END ADD',
  '',
].join('\n');

/** A repo whose .gitignore carries the ADD block, one tracked file per kind. */
function installedFixture(r) {
  makeFeature(r, '0042F-auth', 'feature/0042F-auth');
  h.write(path.join(r.repo, '.gitignore'), ADD_BLOCK);
  h.write(path.join(r.repo, '.codeadd', 'board.json'), '{"committed":true}\n');
  h.write(path.join(r.repo, '.tracked-only', 'kept.txt'), 'tracked\n');
  r.git('add', '.gitignore');
  r.git('add', '-f', '.codeadd/board.json', '.tracked-only/kept.txt');
  r.git('commit', '-m', 'installed layout', '-q');
  h.write(path.join(r.repo, '.codeadd', 'board.json'), '{"changed":"in the source"}\n');
  h.write(path.join(r.repo, '.codeadd', 'manifest.json'), '{"installed":true}\n');
  h.write(path.join(r.repo, '.claude', 'commands', 'x.md'), 'command\n');
}
const wtOf = (r) => path.join(r.repo, '.worktrees', '0042F-auth');

test('build-setup#023 worktree mode copies .codeadd and a provider folder, and never a tracked file', (t) => {
  const r = repo(t);
  installedFixture(r);
  const res = run(r, ['0042F', '--worktree']);
  assert.equal(res.status, 0, res.output);
  has(res, 'COPIED=.codeadd,.claude\n');
  assert.equal(h.read(path.join(wtOf(r), '.codeadd', 'manifest.json')), '{"installed":true}\n');
  assert.equal(h.read(path.join(wtOf(r), '.claude', 'commands', 'x.md')), 'command\n');
  assert.equal(h.read(path.join(wtOf(r), '.codeadd', 'board.json')), '{"committed":true}\n');
  const lines = res.stdout.trim().split('\n');
  assert.match(lines[lines.length - 1], /^BRANCH:/);
  assert.ok(lines.findIndex((l) => l.startsWith('COPIED=')) < lines.length - 1, 'COPIED= comes before BRANCH:');
});

test('build-setup#024 worktree mode with no ADD block prints COPIED=none', (t) => {
  const r = repo(t);
  makeFeature(r, '0042F-auth', 'feature/0042F-auth');
  h.write(path.join(r.repo, '.claude', 'commands', 'x.md'), 'command\n');
  const res = run(r, ['0042F', '--worktree']);
  assert.equal(res.status, 0, res.output);
  has(res, 'COPIED=none\n');
  assert.equal(fs.existsSync(path.join(wtOf(r), '.claude')), false);
});

test('build-setup#025 a block entry whose files are all tracked is not copied and not listed', (t) => {
  const r = repo(t);
  installedFixture(r);
  const res = run(r, ['0042F', '--worktree']);
  assert.equal(res.status, 0, res.output);
  assert.doesNotMatch(res.stdout, /COPIED=.*\.tracked-only/);
  assert.equal(h.read(path.join(wtOf(r), '.tracked-only', 'kept.txt')), 'tracked\n');
});

test('build-setup#026 a second run (STATE:current) and in-place mode print no COPIED= line', (t) => {
  const r = repo(t);
  installedFixture(r);
  assert.equal(run(r, ['0042F', '--worktree']).status, 0);
  const again = run(r, ['0042F', '--worktree']);
  assert.equal(again.status, 0, again.output);
  has(again, 'STATE:current');
  hasNot(again, 'COPIED=');
  const inPlace = repo(t);
  installedFixture(inPlace);
  inPlace.git('checkout', '--', '.codeadd/board.json');
  const res = run(inPlace, ['0042F']);
  assert.equal(res.status, 0, res.output);
  hasNot(res, 'COPIED=');
});

// ─── Domain Skills handoff ────────────────────────────────────────────────

const SAMPLE_SKILL_MD = [
  '---',
  'name: sample-domain',
  'description: Sample generic domain skill',
  '---',
  '',
  '# Sample Domain Skill',
  '',
  '## Review & Audit Rubric',
  '',
  '1. **Clarity:** Clear value prop.',
  '2. **Fidelity:** Matches preset.',
].join('\n');

function writeSkill(baseDir, name = 'sample-domain', preset = 'launch-kit') {
  h.write(path.join(baseDir, '.claude', 'skills', name, 'SKILL.md'), SAMPLE_SKILL_MD);
  if (preset) {
    h.write(
      path.join(baseDir, '.claude', 'skills', name, 'references', 'presets', `${preset}.md`),
      `# Preset ${preset}\n`,
    );
  }
}

test('build-setup#030 feature with installed skill + preset puts inlined bodies + END marker at top and key lines after BRANCH:', (t) => {
  const r = repo(t);
  const featRel = path.join(...DOCS_SEGMENTS, DOCS_LAYOUT.features, '0042F-landing');
  h.write(
    path.join(r.repo, featRel, 'about.md'),
    '---\nid: 0042F\nbranch: feature/0042F-landing\n---\n\n## Scope\n\n- Skills: `sample-domain` (preset: `launch-kit`)\n',
  );
  writeSkill(r.repo, 'sample-domain', 'launch-kit');

  const expectedMeta = h.runScript('feature-skills', [path.join(featRel, 'about.md')], { cwd: r.repo });
  assert.equal(expectedMeta.status, 0, expectedMeta.output);

  const skillLines = SAMPLE_SKILL_MD.split('\n').length;
  const res = run(r, ['0042F']);
  assert.equal(res.status, 0, res.output);
  assert.equal(
    res.stdout,
    [
      'READ_FIRST=.claude/skills/sample-domain/SKILL.md',
      'READ_FIRST=.claude/skills/sample-domain/references/presets/launch-kit.md',
      '=== .claude/skills/sample-domain/SKILL.md ===',
      SAMPLE_SKILL_MD,
      `=== END .claude/skills/sample-domain/SKILL.md (${skillLines} lines) ===`,
      '=== .claude/skills/sample-domain/references/presets/launch-kit.md ===',
      '# Preset launch-kit',
      '=== END .claude/skills/sample-domain/references/presets/launch-kit.md (1 lines) ===',
      '=== END DOMAIN SKILLS (2 files) ===',
      'BRANCH:feature/0042F-landing STATE:created MODE:in-place',
      expectedMeta.stdout.trimEnd(),
      '',
    ].join('\n'),
  );
  assert.ok(res.stdout.indexOf('=== END DOMAIN SKILLS (2 files) ===') < res.stdout.indexOf('BRANCH:'));
  assert.ok(res.stdout.indexOf('=== END DOMAIN SKILLS (2 files) ===') < res.stdout.indexOf('FEATURE_SKILLS='));
  has(res, 'FEATURE_SKILLS=sample-domain(preset:launch-kit)\n');
  has(res, 'READ_FIRST=.claude/skills/sample-domain/SKILL.md\n');
  has(res, 'READ_FIRST=.claude/skills/sample-domain/references/presets/launch-kit.md\n');
  has(res, 'SKILL_RUBRIC=sample-domain:Review & Audit Rubric\n');
  has(res, '[prompt]\nDOMAIN_SKILL=sample-domain (preset: launch-kit) | Read first:');
  has(res, '[audit]\nDOMAIN_SKILL=sample-domain (preset: launch-kit) | Read first:');
});

test('build-setup#031 feature without Skills or with Skills: none stays byte-identical to pre-change output', (t) => {
  const r1 = repo(t);
  makeFeature(r1, '0042F-auth', 'feature/0042F-auth');
  const res1 = run(r1, ['0042F']);
  assert.equal(res1.status, 0, res1.output);
  assert.equal(res1.stdout, 'BRANCH:feature/0042F-auth STATE:created MODE:in-place\n');
  hasNot(res1, '=== END DOMAIN SKILLS ===');

  const r2 = repo(t);
  h.write(
    path.join(r2.repo, ...DOCS_SEGMENTS, DOCS_LAYOUT.features, '0042F-auth', 'about.md'),
    '---\nid: 0042F\nbranch: feature/0042F-auth\n---\n\n- Skills: none\n',
  );
  const res2 = run(r2, ['0042F']);
  assert.equal(res2.status, 0, res2.output);
  assert.equal(res2.stdout, 'BRANCH:feature/0042F-auth STATE:created MODE:in-place\n');
  hasNot(res2, '=== END DOMAIN SKILLS ===');
});

test('build-setup#032 feature with declared but uninstalled skill prints SKILL_NOTICE and exits 0', (t) => {
  const r = repo(t);
  h.write(
    path.join(r.repo, ...DOCS_SEGMENTS, DOCS_LAYOUT.features, '0042F-auth', 'about.md'),
    '---\nid: 0042F\nbranch: feature/0042F-auth\n---\n\n- Skills: `missing-domain` (preset: `foo`)\n',
  );
  const res = run(r, ['0042F']);
  assert.equal(res.status, 0, res.output);
  assert.equal(
    res.stdout,
    [
      'BRANCH:feature/0042F-auth STATE:created MODE:in-place',
      'SKILL_NOTICE=Note: domain skill missing-domain listed in about.md is not installed — continuing without it',
      '',
    ].join('\n'),
  );
  hasNot(res, 'FEATURE_SKILLS=');
  hasNot(res, '[prompt]');
  hasNot(res, '[audit]');
  hasNot(res, '=== END DOMAIN SKILLS ===');
});

test('build-setup#033 worktree mode emits READ_FIRST paths valid inside the worktree', (t) => {
  // Case A: installed layout copied into worktree -> relative paths exist in worktree
  const p = h.makeProject();
  t.after(p.cleanup);
  h.write(
    path.join(p.docs, DOCS_LAYOUT.features, '0042F-landing', 'about.md'),
    '---\nbranch: feature/0042F-landing\n---\n\n- Skills: `sample-domain` (preset: `launch-kit`)\n',
  );
  h.write(path.join(p.repo, '.gitignore'), ADD_BLOCK);
  p.git('add', '.gitignore');
  p.git('commit', '-m', 'ignore installed', '-q');
  h.write(path.join(p.repo, '.codeadd', 'manifest.json'), '{"providers":["claude"]}\n');
  writeSkill(p.repo, 'sample-domain', 'launch-kit');

  const resA = h.runScript('build-setup', ['0042F', '--worktree'], { cwd: p.repo });
  assert.equal(resA.status, 0, resA.output);
  assert.ok(resA.stdout.startsWith('READ_FIRST=.claude/skills/sample-domain/SKILL.md\n'));
  assert.ok(resA.stdout.indexOf('=== END DOMAIN SKILLS (2 files) ===') < resA.stdout.indexOf('DOCS=linked'));
  const wtA = path.join(p.repo, '.worktrees', '0042F-landing');
  const readFirstA = [...new Set(
    resA.stdout
      .split('\n')
      .filter((l) => l.startsWith('READ_FIRST='))
      .map((l) => l.slice('READ_FIRST='.length)),
  )];
  assert.equal(readFirstA.length, 2);
  for (const rf of readFirstA) {
    assert.equal(fs.existsSync(path.resolve(wtA, rf)), true, `missing in worktree: ${rf}`);
  }
  has(resA, SAMPLE_SKILL_MD);
  has(resA, '# Preset launch-kit\n');

  // Case B: COPIED=none (skill only in primary checkout) -> paths resolve validly from worktree
  const r = repo(t);
  h.write(
    path.join(r.repo, ...DOCS_SEGMENTS, DOCS_LAYOUT.features, '0042F-landing', 'about.md'),
    '---\nbranch: feature/0042F-landing\n---\n\n- Skills: `sample-domain` (preset: `launch-kit`)\n',
  );
  writeSkill(r.repo, 'sample-domain', 'launch-kit');

  const resB = run(r, ['0042F', '--worktree']);
  assert.equal(resB.status, 0, resB.output);
  has(resB, 'COPIED=none\n');
  assert.ok(resB.stdout.indexOf('=== END DOMAIN SKILLS (2 files) ===') < resB.stdout.indexOf('COPIED=none'));
  const wtB = path.join(r.repo, '.worktrees', '0042F-landing');
  const readFirstB = [...new Set(
    resB.stdout
      .split('\n')
      .filter((l) => l.startsWith('READ_FIRST='))
      .map((l) => l.slice('READ_FIRST='.length)),
  )];
  assert.equal(readFirstB.length, 2);
  for (const rf of readFirstB) {
    assert.equal(fs.existsSync(path.resolve(wtB, rf)), true, `missing from worktree: ${rf}`);
  }
  has(resB, SAMPLE_SKILL_MD);
  has(resB, '# Preset launch-kit\n');
});

test('build-setup#034 epic resolves skills from the in-scope subfeature when epic about.md omits Skills', (t) => {
  const r = repo(t);
  const featRel = path.join(...DOCS_SEGMENTS, DOCS_LAYOUT.features, '0042F-epic');
  h.write(path.join(r.repo, featRel, 'about.md'), '---\nid: 0042F\nbranch: feature/0042F-epic\n---\n# Epic\n');
  h.write(
    path.join(r.repo, featRel, 'epic.md'),
    [
      '# Epic',
      '',
      '| SF | Title | Status |',
      '|---|---|---|',
      '| SF01 | Done slice | done |',
      '| SF02 | Active slice | pending |',
    ].join('\n'),
  );
  h.write(path.join(r.repo, featRel, 'subfeatures', 'SF01-done', 'about.md'), '- Skills: `old-skill`\n');
  h.write(
    path.join(r.repo, featRel, 'subfeatures', 'SF02-active', 'about.md'),
    '- Skills: `sample-domain` (preset: `launch-kit`)\n',
  );
  writeSkill(r.repo, 'old-skill', null);
  writeSkill(r.repo, 'sample-domain', 'launch-kit');

  const res = run(r, ['0042F']);
  assert.equal(res.status, 0, res.output);
  has(res, 'FEATURE_SKILLS=sample-domain(preset:launch-kit)\n');
  hasNot(res, 'old-skill');
});

test('build-setup#036 two-skill fixture exceeding 20000 bytes prints READ_FIRST + INLINE=skipped (size) at top without bodies', (t) => {
  const r = repo(t);
  const featRel = path.join(...DOCS_SEGMENTS, DOCS_LAYOUT.features, '0042F-big');
  h.write(
    path.join(r.repo, featRel, 'about.md'),
    '---\nid: 0042F\nbranch: feature/0042F-big\n---\n\n- Skills: `skill-one`, `skill-two`\n',
  );
  const filler = `${'y'.repeat(200)}\n`.repeat(60);
  h.write(path.join(r.repo, '.claude', 'skills', 'skill-one', 'SKILL.md'), `# Skill One\n${filler}`);
  h.write(path.join(r.repo, '.claude', 'skills', 'skill-two', 'SKILL.md'), `# Skill Two\n${filler}`);

  const res = run(r, ['0042F']);
  assert.equal(res.status, 0, res.output);
  const expectedTop = [
    'READ_FIRST=.claude/skills/skill-one/SKILL.md',
    'READ_FIRST=.claude/skills/skill-two/SKILL.md',
    'INLINE=skipped (size): Read every READ_FIRST= path in full before dispatching.',
    'BRANCH:feature/0042F-big STATE:created MODE:in-place',
  ].join('\n');
  assert.ok(res.stdout.startsWith(expectedTop), res.stdout);
  hasNot(res, '=== .claude/skills/skill-one/SKILL.md ===');
  hasNot(res, '=== END DOMAIN SKILLS');
});

test('build-setup#035 existing exit codes remain unchanged when about.md declares Skills', (t) => {
  const rDirty = repo(t);
  h.write(
    path.join(rDirty.repo, ...DOCS_SEGMENTS, DOCS_LAYOUT.features, '0042F-auth', 'about.md'),
    '---\nbranch: feature/0042F-auth\n---\n\n- Skills: `sample-domain`\n',
  );
  writeSkill(rDirty.repo, 'sample-domain', null);
  dirtyTracked(rDirty);
  const res5 = run(rDirty, ['0042F']);
  assert.equal(res5.status, 5);
  assert.equal(res5.stdout, '');

  const rInv = repo(t);
  h.write(
    path.join(rInv.repo, ...DOCS_SEGMENTS, DOCS_LAYOUT.features, '0042F-auth', 'about.md'),
    '---\nbranch: bad-branch\n---\n\n- Skills: `sample-domain`\n',
  );
  const res3 = run(rInv, ['0042F']);
  assert.equal(res3.status, 3);
  assert.equal(res3.stdout, '');
});
