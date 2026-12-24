const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '../..');
const budgetScript = path.join(root, 'scripts', 'context-budget.cjs');
const { measureCommand, measureAll, checkBudget, lowerBudget, firstStepOffset } = require(budgetScript);
const { stripHtmlComments } = require(path.join(root, 'scripts', 'build.js'));
const stripped = (text) => Buffer.byteLength(stripHtmlComments(text));

function tree(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ctx-budget-'));
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  }
  return dir;
}

const SKILL_A = 'A'.repeat(100);
const SKILL_B = 'B'.repeat(50);
const HUMAN = 'H'.repeat(30);

function fixture(command) {
  return tree({
    'commands/demo.md': command,
    'skills/add--a/SKILL.md': SKILL_A,
    'skills/add--b/SKILL.md': SKILL_B,
    'skills/add--human-interaction/SKILL.md': HUMAN,
  });
}

test('a skill named before the first STEP counts as start, one named later only as referenced', () => {
  const cmd = 'Load {{skill:add--a/SKILL.md}}.\n\n## STEP demo.one\n\nThen {{skill:add--b/SKILL.md}}.\n';
  const m = measureCommand(fixture(cmd), 'demo');
  assert.equal(m.command, stripped(cmd));
  assert.equal(m.start, m.command + SKILL_A.length);
  assert.equal(m.referenced, m.command + SKILL_A.length + SKILL_B.length);
  assert.deepEqual(m.startFiles, ['add--a/SKILL.md']);
});

test('HTML comments are not counted, and a skill named only inside one is not loaded', () => {
  const cmd = '<!-- uses:\n- skill: {{skill:add--b/SKILL.md}}\n-->\n# Demo\n\n## STEP demo.one\n';
  const m = measureCommand(fixture(cmd), 'demo');
  assert.equal(m.command, stripped(cmd));
  assert.ok(m.command < Buffer.byteLength(cmd));
  assert.equal(m.referenced, m.command);
});

test('the agent-mode.interaction slot adds the default interaction skill to both numbers', () => {
  const cmd = '<!-- slot:agent-mode.interaction fallback="x" -->\n# Demo\n\n## STEP demo.one\n';
  const m = measureCommand(fixture(cmd), 'demo');
  assert.equal(m.start, m.command + HUMAN.length);
  assert.ok(m.startFiles.includes('add--human-interaction/SKILL.md'));
});

test('a STEP heading inside a code fence does not end the start section', () => {
  const text = 'intro\n```\n## STEP fake\n```\nmore\n## STEP real\n';
  assert.equal(firstStepOffset(text), text.indexOf('## STEP real'));
});

test('a command with no STEP heading counts every skill it names as start', () => {
  const m = measureCommand(fixture('Use {{skill:add--a/SKILL.md}} and {{skill:add--b/SKILL.md}}.\n'), 'demo');
  assert.equal(m.start, m.referenced);
});

test('a missing skill file is reported, not counted', () => {
  const m = measureCommand(fixture('Load {{skill:add--gone/SKILL.md}}.\n'), 'demo');
  assert.deepEqual(m.missing, ['add--gone/SKILL.md']);
  assert.equal(m.start, m.command);
});

test('checkBudget flags a command over its limit and one with no limit', () => {
  const measured = [{ name: 'x', start: 10, referenced: 20 }, { name: 'y', start: 1, referenced: 1 }];
  const problems = checkBudget(measured, { commands: { x: { start: 9, referenced: 20 } } });
  assert.equal(problems.length, 2);
  assert.match(problems[0], /^x: start 10 bytes is over its limit of 9 \(\+1\)/);
  assert.match(problems[1], /^y: no limit/);
});

test('lowerBudget lowers a limit to a smaller measurement and never raises one', () => {
  const budget = { commands: { x: { start: 10, referenced: 20 } } };
  const { budget: next, changed } = lowerBudget([{ name: 'x', start: 8, referenced: 25 }], budget);
  assert.deepEqual(next.commands.x, { start: 8, referenced: 20 });
  assert.deepEqual(changed, ['x.start: 10 -> 8']);
  assert.deepEqual(budget.commands.x, { start: 10, referenced: 20 }, 'the input is not mutated');
});

test('the real tree: every product command has a limit and is within it', () => {
  const budget = JSON.parse(fs.readFileSync(path.join(root, 'scripts', 'context-budget.json'), 'utf8'));
  const measured = measureAll();
  assert.ok(measured.length > 0);
  assert.deepEqual(checkBudget(measured, budget), []);
  for (const m of measured) assert.deepEqual(m.missing, [], `${m.name} names a skill file that does not exist`);
});

test('the CLI exits 0 with --check on the real tree and 2 on an unknown option', () => {
  const ok = spawnSync(process.execPath, [budgetScript, '--check'], { cwd: root, encoding: 'utf8' });
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /BUDGET=ok/);
  const bad = spawnSync(process.execPath, [budgetScript, '--nope'], { cwd: root, encoding: 'utf8' });
  assert.equal(bad.status, 2);
});
