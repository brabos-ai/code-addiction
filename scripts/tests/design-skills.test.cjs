'use strict';
// design-skills.cjs: finds the design plugin's skills and prints each UX agent's prompt lines.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const CODEADD = path.resolve(__dirname, '..', '..', 'framwork', '.codeadd');
const SCRIPT = path.join(CODEADD, 'scripts', 'design-skills.cjs');
const DATA = 'ui-ux-pro-max';
const DIRECTION = 'frontend-design';

function sandbox(t, { project = {}, home = {}, providers = ['claude'] } = {}) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'design-skills-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dirs = { project: path.join(root, 'project'), home: path.join(root, 'home') };
  const put = (base, files) => {
    fs.mkdirSync(base, { recursive: true });
    for (const [rel, text] of Object.entries(files)) {
      const full = path.join(base, rel);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, text);
    }
  };
  put(dirs.project, { '.codeadd/manifest.json': JSON.stringify({ providers }), ...project });
  put(dirs.home, home);
  return dirs;
}

function run({ project, home }, extraEnv = {}) {
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  delete env.CLAUDE_CODE_PLUGIN_CACHE_DIR;
  const r = spawnSync(process.execPath, [SCRIPT], { cwd: project, env: { ...env, ...extraEnv }, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const blocks = {};
  let current = null;
  const head = {};
  for (const line of r.stdout.trim().split('\n')) {
    const name = /^\[(.+)\]$/.exec(line)?.[1];
    if (name) blocks[(current = name)] = [];
    else if (current) blocks[current].push(line);
    else head[line.slice(0, line.indexOf('='))] = line.slice(line.indexOf('=') + 1);
  }
  return { head, flow: blocks['ux-flow-agent'], layout: blocks['ux-layout-agent'], critique: blocks['ux-agent'] };
}

const skill = (root, name) => ({ [`${root}/skills/${name}/SKILL.md`]: '# skill\n' });
const NONE = ['(no design line)'];
const screens = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`src/Screen${i}.tsx`, '']));

test('only ui-ux-pro-max, new project: every agent gets it, the flow agent with the wide search', (t) => {
  const box = sandbox(t, { project: skill('.claude', DATA) });
  const out = run(box);
  const line = `DESIGN_SOURCE=${DATA} ${path.join(box.project, '.claude', 'skills', DATA)}`;
  assert.equal(out.head.DESIGN_SKILLS, DATA);
  assert.match(out.head.DESIGN_PROJECT, /^new /);
  assert.deepEqual(out.flow, [line, 'DESIGN_SEARCH=design-system']);
  assert.deepEqual(out.layout, [line]);
  assert.deepEqual(out.critique, [line]);
});

test('only frontend-design, new project: the flow agent alone gets the direction', (t) => {
  const box = sandbox(t, { project: skill('.agents', DIRECTION) });
  const out = run(box);
  assert.equal(out.head.DESIGN_SKILLS, DIRECTION);
  assert.deepEqual(out.flow, [`DESIGN_DIRECTION=${DIRECTION} ${path.join(box.project, '.agents', 'skills', DIRECTION)}`]);
  assert.deepEqual(out.layout, NONE);
  assert.deepEqual(out.critique, NONE);
});

test('both, new project: the flow agent never sees ui-ux-pro-max', (t) => {
  const out = run(sandbox(t, { project: { ...skill('.claude', DATA), ...skill('.claude', DIRECTION) } }));
  assert.equal(out.head.DESIGN_SKILLS, `${DATA},${DIRECTION}`);
  assert.equal(out.flow.length, 1);
  assert.match(out.flow[0], /^DESIGN_DIRECTION=frontend-design /);
  for (const agent of [out.layout, out.critique]) assert.match(agent.join('\n'), /^DESIGN_SOURCE=ui-ux-pro-max /);
});

test('both, existing project: frontend-design does not apply and the search only fills gaps', (t) => {
  const out = run(sandbox(t, { project: { ...skill('.claude', DATA), ...skill('.claude', DIRECTION), ...screens(5) } }));
  assert.match(out.head.DESIGN_PROJECT, /^existing /);
  assert.match(out.flow[0], /^DESIGN_SOURCE=ui-ux-pro-max /);
  assert.equal(out.flow[1], 'DESIGN_SEARCH=gaps');
  assert.equal(out.flow.length, 2);
});

test('only frontend-design, existing project: no agent gets a line', (t) => {
  const out = run(sandbox(t, { project: { ...skill('.claude', DIRECTION), ...screens(5) } }));
  assert.deepEqual([out.flow, out.layout, out.critique], [NONE, NONE, NONE]);
});

test('no skill: says none and exits 0', (t) => {
  const out = run(sandbox(t));
  assert.equal(out.head.DESIGN_SKILLS, 'none');
  assert.deepEqual([out.flow, out.layout, out.critique], [NONE, NONE, NONE]);
});

test('a skill in the home folder is found, and the project copy wins over it', (t) => {
  const home = skill('.config/opencode', DATA);
  const inHome = sandbox(t, { home });
  assert.equal(run(inHome).layout[0], `DESIGN_SOURCE=${DATA} ${path.join(inHome.home, '.config', 'opencode', 'skills', DATA)}`);
  const both = sandbox(t, { home, project: skill('.cursor', DATA) });
  assert.equal(run(both).layout[0], `DESIGN_SOURCE=${DATA} ${path.join(both.project, '.cursor', 'skills', DATA)}`);
});

test('marketplace installs are found inside installPath, in the default and the custom cache dir', (t) => {
  const cases = [
    [DATA, 'ui-ux-pro-max@ui-ux-pro-max-skill', '.claude/skills'],
    [DIRECTION, 'frontend-design@claude-plugins-official', 'skills'],
    [DIRECTION, 'example-skills@anthropic-agent-skills', 'skills'],
  ];
  for (const [name, key, inside] of cases) {
    const box = sandbox(t, { home: { [`cache/pkg/${inside}/${name}/SKILL.md`]: '# skill\n' } });
    const registry = JSON.stringify({ version: 2, plugins: { 'other@x': [{ installPath: '/nope' }], [key]: [{ installPath: path.join(box.home, 'cache', 'pkg') }] } });
    const def = path.join(box.home, '.claude', 'plugins');
    fs.mkdirSync(def, { recursive: true });
    fs.writeFileSync(path.join(def, 'installed_plugins.json'), registry);
    assert.equal(run(box).head.DESIGN_SKILLS, name, key);
    assert.ok(run(box).flow[0].endsWith(path.join('cache', 'pkg', ...inside.split('/'), name)), key);

    const custom = path.join(box.home, 'custom');
    fs.mkdirSync(custom);
    fs.renameSync(path.join(def, 'installed_plugins.json'), path.join(custom, 'installed_plugins.json'));
    assert.equal(run(box).head.DESIGN_SKILLS, 'none', key);
    assert.equal(run(box, { CLAUDE_CODE_PLUGIN_CACHE_DIR: custom }).head.DESIGN_SKILLS, name, key);
  }
});

test('a broken registry or a folder with no SKILL.md is no skill, not a crash', (t) => {
  const box = sandbox(t, { home: { '.claude/plugins/installed_plugins.json': '{ not json' }, project: { '.claude/skills/ui-ux-pro-max/README.md': '' } });
  assert.equal(run(box).head.DESIGN_SKILLS, 'none');
});

test('a design-system document makes the project existing', (t) => {
  for (const doc of ['.codeadd/docs/design-system.md', 'design-system/shop/MASTER.md']) {
    const out = run(sandbox(t, { project: { ...skill('.claude', DIRECTION), [doc]: '# tokens\n' } }));
    assert.match(out.head.DESIGN_PROJECT, /^existing \(design system in /, doc);
    assert.deepEqual(out.flow, NONE, doc);
  }
});

test('tests, stories, dependencies and build output are not UI files', (t) => {
  const noise = {};
  for (let i = 0; i < 6; i += 1) {
    noise[`src/a${i}.test.tsx`] = '';
    noise[`src/a${i}.stories.tsx`] = '';
    noise[`node_modules/x/c${i}.jsx`] = '';
    noise[`dist/p${i}.html`] = '';
    noise[`.next/q${i}.html`] = '';
  }
  assert.match(run(sandbox(t, { project: { ...noise, ...screens(4) } })).head.DESIGN_PROJECT, /^new \(4 UI file/);
});

test('providers with no agent injection also get the rules file, and it exists', (t) => {
  const out = run(sandbox(t, { providers: ['claude', 'cursor'], project: skill('.claude', DATA) }));
  for (const [agent, lines] of [['ux-flow-agent', out.flow], ['ux-layout-agent', out.layout], ['ux-agent', out.critique]]) {
    const file = /^DESIGN_RULES=(.+) \(read it first and follow it\)$/.exec(lines.at(-1))?.[1];
    assert.equal(path.basename(file), `${agent}.md`);
    assert.ok(fs.existsSync(file), file);
  }
});
