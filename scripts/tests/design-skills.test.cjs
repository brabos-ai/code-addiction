'use strict';
// design-skills.cjs: finds the design plugin's skill and prints @ux-flow-agent's prompt line.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const CODEADD = path.resolve(__dirname, '..', '..', 'framwork', '.codeadd');
const SCRIPT = path.join(CODEADD, 'scripts', 'design-skills.cjs');
const SKILL = 'frontend-design';
const RETIRED = 'ui-ux-pro-max';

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
  assert.deepEqual(Object.keys(blocks), ['ux-flow-agent']);
  return { head, flow: blocks['ux-flow-agent'] };
}

const skill = (root, name = SKILL) => ({ [`${root}/skills/${name}/SKILL.md`]: '# skill\n' });
const NONE = ['(no design line)'];
const screens = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`src/Screen${i}.tsx`, '']));

test('new project: the flow agent gets the direction and nothing else', (t) => {
  const box = sandbox(t, { project: skill('.agents') });
  const out = run(box);
  assert.equal(out.head.DESIGN_SKILLS, SKILL);
  assert.match(out.head.DESIGN_PROJECT, /^new /);
  assert.equal(out.head.DESIGN_NOTICE, undefined);
  assert.deepEqual(out.flow, [`DESIGN_DIRECTION=${SKILL} ${path.join(box.project, '.agents', 'skills', SKILL)}`]);
});

test('existing project: no line and no notice, with or without the skill', (t) => {
  for (const project of [{ ...skill('.claude'), ...screens(5) }, screens(5)]) {
    const out = run(sandbox(t, { project }));
    assert.match(out.head.DESIGN_PROJECT, /^existing /);
    assert.equal(out.head.DESIGN_NOTICE, undefined);
    assert.deepEqual(out.flow, NONE);
  }
});

test('ui-ux-pro-max next to frontend-design is never named', (t) => {
  const out = run(sandbox(t, { project: { ...skill('.claude', RETIRED), ...skill('.claude') } }));
  assert.equal(out.head.DESIGN_SKILLS, SKILL);
  assert.equal(out.flow.length, 1);
  assert.match(out.flow[0], /^DESIGN_DIRECTION=frontend-design /);
});

test('skill missing in a new project, ui-ux-pro-max or not: none, exit 0 and a notice that says how to install', (t) => {
  for (const project of [{}, skill('.claude', RETIRED)]) {
    const out = run(sandbox(t, { project }));
    assert.equal(out.head.DESIGN_SKILLS, 'none');
    assert.deepEqual(out.flow, NONE);
    for (const s of ['npx skills add anthropics/skills --skill frontend-design', '/add-setup', 'ui-ux-pro-max is no longer used']) {
      assert.ok(out.head.DESIGN_NOTICE.includes(s), s);
    }
  }
});

test('a skill in the home folder is found, and the project copy wins over it', (t) => {
  const home = skill('.config/opencode');
  const inHome = sandbox(t, { home });
  assert.equal(run(inHome).flow[0], `DESIGN_DIRECTION=${SKILL} ${path.join(inHome.home, '.config', 'opencode', 'skills', SKILL)}`);
  const both = sandbox(t, { home, project: skill('.cursor') });
  assert.equal(run(both).flow[0], `DESIGN_DIRECTION=${SKILL} ${path.join(both.project, '.cursor', 'skills', SKILL)}`);
});

test('marketplace installs are found inside installPath, in the default and the custom cache dir', (t) => {
  for (const key of ['frontend-design@claude-plugins-official', 'example-skills@anthropic-agent-skills']) {
    const box = sandbox(t, { home: { [`cache/pkg/skills/${SKILL}/SKILL.md`]: '# skill\n' } });
    const registry = JSON.stringify({ version: 2, plugins: { 'other@x': [{ installPath: '/nope' }], [key]: [{ installPath: path.join(box.home, 'cache', 'pkg') }] } });
    const def = path.join(box.home, '.claude', 'plugins');
    fs.mkdirSync(def, { recursive: true });
    fs.writeFileSync(path.join(def, 'installed_plugins.json'), registry);
    assert.equal(run(box).head.DESIGN_SKILLS, SKILL, key);
    assert.ok(run(box).flow[0].endsWith(path.join('cache', 'pkg', 'skills', SKILL)), key);

    const custom = path.join(box.home, 'custom');
    fs.mkdirSync(custom);
    fs.renameSync(path.join(def, 'installed_plugins.json'), path.join(custom, 'installed_plugins.json'));
    assert.equal(run(box).head.DESIGN_SKILLS, 'none', key);
    assert.equal(run(box, { CLAUDE_CODE_PLUGIN_CACHE_DIR: custom }).head.DESIGN_SKILLS, SKILL, key);
  }
});

test('a broken registry or a folder with no SKILL.md is no skill, not a crash', (t) => {
  const box = sandbox(t, { home: { '.claude/plugins/installed_plugins.json': '{ not json' }, project: { '.claude/skills/frontend-design/README.md': '' } });
  assert.equal(run(box).head.DESIGN_SKILLS, 'none');
});

test('a design-system document makes the project existing', (t) => {
  for (const doc of ['.codeadd/docs/design-system.md', 'design-system/shop/MASTER.md']) {
    const out = run(sandbox(t, { project: { ...skill('.claude'), [doc]: '# tokens\n' } }));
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
  const out = run(sandbox(t, { providers: ['claude', 'cursor'], project: skill('.claude') }));
  const file = /^DESIGN_RULES=(.+) \(read it first and follow it\)$/.exec(out.flow.at(-1))?.[1];
  assert.equal(path.basename(file), 'ux-flow-agent.md');
  assert.ok(fs.existsSync(file), file);
});
