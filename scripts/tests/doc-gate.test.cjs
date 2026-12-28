'use strict';
// doc-gate.cjs: the mechanical checks of the add--doc-schemas Validation Gate.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const SCRIPT = path.resolve(__dirname, '..', '..', 'framwork', '.codeadd', 'scripts', 'doc-gate.cjs');

function repo(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'docgate-'));
  for (const [rel, text] of Object.entries(files)) {
    const full = path.join(root, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, text);
  }
  return root;
}
const run = (root, rel, schema) => spawnSync(process.execPath, [SCRIPT, path.join(root, rel), schema], { encoding: 'utf8' });

const FEATURE = (extra = '', body = '') => `---\nid: 0001F\ntype: feature\nschema: 1\nbranch: feature/0001F-note-tags\n${extra}---\n\n# Note tags\n\n## TL;DR\n\nTags.\n${body}`;
const DIR = '.codeadd/docs/features/0001F-note-tags/about.md';

test('a well-formed feature doc with resolvable relations passes', () => {
  const root = repo({
    [DIR]: FEATURE('', '\n## Relations\n- depends_on [[0002F]] — needs the store\n'),
    '.codeadd/docs/features/0002F-store/about.md': '---\nid: 0002F\ntype: feature\n---\n',
  });
  const r = run(root, DIR, 'feature');
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /^GATE=pass$/m);
});

test('wrong type, missing schema and a branch slug that is not the folder fail', () => {
  const root = repo({ [DIR]: '---\nid: 0001F\ntype: feature-plan\nbranch: feature/0001F-other\n---\n' });
  const r = run(root, DIR, 'feature');
  assert.equal(r.status, 1);
  assert.match(r.stdout, /FAIL: type — expected `type: feature`/);
  assert.match(r.stdout, /FAIL: schema — no `schema:` line/);
  assert.match(r.stdout, /FAIL: branch — slug `0001F-other` is not the directory name `0001F-note-tags`/);
});

test('no frontmatter fails; a feature with no branch only warns', () => {
  const none = repo({ [DIR]: '# Note tags\n' });
  assert.equal(run(none, DIR, 'feature').status, 1);
  const legacy = repo({ [DIR]: '---\nid: 0001F\ntype: feature\nschema: 1\n---\n' });
  const r = run(legacy, DIR, 'feature');
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /WARN: branch/);
});

test('a malformed relation line and an id no document has both fail', () => {
  const root = repo({ [DIR]: FEATURE('', '\n## Relations\n- related [[0002F]]\n- part_of [[9999F]]\n\n## Observations\n- none\n') });
  const r = run(root, DIR, 'feature');
  assert.equal(r.status, 1);
  assert.match(r.stdout, /FAIL: relations — malformed line: - related \[\[0002F\]\]/);
  assert.match(r.stdout, /FAIL: relations — \[\[9999F\]\] is the id of no document/);
  assert.doesNotMatch(r.stdout, /none/);
});

test('usage: missing arguments or file exit 2', () => {
  assert.equal(spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' }).status, 2);
  assert.equal(spawnSync(process.execPath, [SCRIPT, '/nope.md', 'feature'], { encoding: 'utf8' }).status, 2);
});

test('the single word None passes; an empty section and None beside relations fail', () => {
  const none = repo({ [DIR]: FEATURE('', '\n## Relations\n\nNone\n\n## Observations\n- none\n') });
  const ok = run(none, DIR, 'feature');
  assert.equal(ok.status, 0, ok.stdout);
  assert.match(ok.stdout, /^GATE=pass$/m);

  const empty = repo({ [DIR]: FEATURE('', '\n## Relations\n\n## Observations\n- none\n') });
  const e = run(empty, DIR, 'feature');
  assert.equal(e.status, 1);
  assert.match(e.stdout, /FAIL: relations — the section is empty/);

  const mixed = repo({
    [DIR]: FEATURE('', '\n## Relations\nNone\n- depends_on [[0002F]]\n'),
    '.codeadd/docs/features/0002F-store/about.md': '---\nid: 0002F\ntype: feature\n---\n',
  });
  const m = run(mixed, DIR, 'feature');
  assert.equal(m.status, 1);
  assert.match(m.stdout, /FAIL: relations — None is the whole section or no line of it/);
});

test('a document with no Relations section is not judged by this check', () => {
  const root = repo({ [DIR]: FEATURE() });
  const r = run(root, DIR, 'feature');
  assert.equal(r.status, 0, r.stdout);
});

const runKr = (root, rel) =>
  spawnSync(process.execPath, [SCRIPT, '--knowledge-record', path.join(root, rel)], { encoding: 'utf8' });

test('--knowledge-record passes with valid TL;DR and relation', () => {
  const root = repo({
    [DIR]: FEATURE('', '\n## Relations\n- depends_on [[0002F]]\n'),
  });
  const r = runKr(root, DIR);
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /^KNOWLEDGE_RECORD=ok$/m);
  assert.match(r.stdout, /^TLDR=ok$/m);
  assert.match(r.stdout, /^RELATIONS=ok$/m);
});

test('--knowledge-record passes with valid TL;DR and None', () => {
  const root = repo({
    [DIR]: FEATURE('', '\n## Relations\nNone\n'),
  });
  const r = runKr(root, DIR);
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /^KNOWLEDGE_RECORD=ok$/m);
});

test('--knowledge-record fails when TL;DR is missing or empty', () => {
  const missing = repo({ [DIR]: '---\nid: 0001F\n---\n\n## Relations\nNone\n' });
  const rm = runKr(missing, DIR);
  assert.equal(rm.status, 1);
  assert.match(rm.stdout, /^KNOWLEDGE_RECORD=broken$/m);
  assert.match(rm.stdout, /^TLDR=missing$/m);
  assert.match(rm.stdout, /^RELATIONS=ok$/m);

  const empty = repo({ [DIR]: '---\nid: 0001F\n---\n\n## TL;DR\n\n## Relations\nNone\n' });
  const re = runKr(empty, DIR);
  assert.equal(re.status, 1);
  assert.match(re.stdout, /^KNOWLEDGE_RECORD=broken$/m);
  assert.match(re.stdout, /^TLDR=empty$/m);
  assert.match(re.stdout, /^RELATIONS=ok$/m);
});

test('--knowledge-record fails when Relations is missing, empty, or malformed', () => {
  const missing = repo({ [DIR]: FEATURE() });
  const rm = runKr(missing, DIR);
  assert.equal(rm.status, 1);
  assert.match(rm.stdout, /^KNOWLEDGE_RECORD=broken$/m);
  assert.match(rm.stdout, /^RELATIONS=missing$/m);

  const empty = repo({ [DIR]: FEATURE('', '\n## Relations\n\n## Notes\nhello\n') });
  const re = runKr(empty, DIR);
  assert.equal(re.status, 1);
  assert.match(re.stdout, /^KNOWLEDGE_RECORD=broken$/m);
  assert.match(re.stdout, /^RELATIONS=empty$/m);

  const malformed = repo({ [DIR]: FEATURE('', '\n## Relations\njust some prose\n') });
  const rf = runKr(malformed, DIR);
  assert.equal(rf.status, 1);
  assert.match(rf.stdout, /^KNOWLEDGE_RECORD=broken$/m);
  assert.match(rf.stdout, /^RELATIONS=invalid$/m);
});

test('--knowledge-record reports broken and exits 1 on missing or unreadable file', () => {
  const missingPath = '/does-not-exist.md';
  const rm = spawnSync(process.execPath, [SCRIPT, '--knowledge-record', missingPath], { encoding: 'utf8' });
  assert.equal(rm.status, 1, rm.stdout);
  assert.match(rm.stdout, /^KNOWLEDGE_RECORD=broken$/m);
  assert.match(rm.stdout, /^TLDR=missing$/m);
  assert.match(rm.stdout, /^RELATIONS=missing$/m);
  assert.match(rm.stdout, new RegExp(`^DETAIL=.*${missingPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'm'));

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'docgate-dir-'));
  const rd = spawnSync(process.execPath, [SCRIPT, '--knowledge-record', dir], { encoding: 'utf8' });
  assert.equal(rd.status, 1, rd.stdout);
  assert.match(rd.stdout, /^KNOWLEDGE_RECORD=broken$/m);
  assert.match(rd.stdout, /^TLDR=missing$/m);
  assert.match(rd.stdout, /^RELATIONS=missing$/m);
  assert.match(rd.stdout, /^DETAIL=.*docgate-dir-/m);
});

test('--knowledge-record exits 2 on bad args', () => {
  assert.equal(
    spawnSync(process.execPath, [SCRIPT, '--knowledge-record'], { encoding: 'utf8' }).status,
    2,
  );
  assert.equal(
    spawnSync(process.execPath, [SCRIPT, '--knowledge-record', '/a.md', '/b.md'], { encoding: 'utf8' }).status,
    2,
  );
});
