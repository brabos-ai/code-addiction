#!/usr/bin/env node
'use strict';
// ============================================
// DESIGN-SKILLS (native)
// Finds the two design skills of the `design` plugin and prints the exact lines
// each UX agent's prompt carries in /add-plan. The model copies; it does not
// search for the skills and does not decide which one applies.
// ============================================
// Usage:  node .codeadd/scripts/design-skills.cjs        (from the project root)
// Output: DESIGN_SKILLS=<found, comma separated|none>
//         DESIGN_PROJECT=<new|existing> (<why>)
//         then `[ux-flow-agent]`, `[ux-layout-agent]`, `[ux-agent]`, each
//         followed by its lines, or by `(no design line)`.
// Exit:   0 always. No skill found is a normal answer, not an error.
//
// WHO GETS WHAT
//   frontend-design found, new project   ux-flow-agent: DESIGN_DIRECTION only.
//                                        It decides style, color and type, so
//                                        the agent never sees ui-ux-pro-max.
//   ui-ux-pro-max alone, new project     ux-flow-agent: DESIGN_SOURCE and
//                                        DESIGN_SEARCH=design-system
//   existing project                     ux-flow-agent: DESIGN_SOURCE and
//                                        DESIGN_SEARCH=gaps when ui-ux-pro-max
//                                        is found. frontend-design does not
//                                        apply: the project has its own look.
//   ux-layout-agent, ux-agent            DESIGN_SOURCE when ui-ux-pro-max is
//                                        found (chart type, UX evidence)
//   any agent with a line, when an installed provider gets no agent injection:
//                                        DESIGN_RULES=<file>, the same rules
//                                        Claude Code injects into the agent.
//
// A NEW project has no design-system document and fewer than 5 UI files.
//
// WHERE IT LOOKS: the same places as the plugin's `detect` in
// cli/src/plugins.json. cli/tests/plugins.test.js holds the two equal.
// Dependencies: Node built-ins, docs-root.cjs.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DOCS_LAYOUT, docsRoot, repoTop, toPosix } = require('./docs-root.cjs');

const DATA = 'ui-ux-pro-max';
const DIRECTION = 'frontend-design';
const PROJECT_ROOTS = ['.claude', '.cursor', '.agents', '.agent', '.opencode', '.zcode'];
const HOME_ROOTS = ['.claude', '.cursor', '.agents', '.zcode', '.config/opencode'];
const MARKETPLACE = {
  [DATA]: (key) => key.startsWith(`${DATA}@`),
  [DIRECTION]: (key) => key.startsWith(`${DIRECTION}@`) || key.startsWith('example-skills@anthropic-agent-skills'),
};
const NEW_PROJECT_BELOW = 5;
const UI_FILE = /\.(tsx|jsx|vue|svelte|astro|html|ejs|hbs|erb|twig|cshtml|razor)$|\.blade\.php$/i;
const NOT_UI = /\.(test|spec|stories)\.[a-z]+$/i;
const SKIP_DIRS = new Set(['node_modules', 'dist', 'build', 'out', 'coverage', 'vendor', 'target', 'tmp']);
const RULES_DIR = path.resolve(__dirname, '..', 'plugins', 'design', 'fragments', 'agents');

const isFile = (f) => {
  try { return fs.statSync(f).isFile(); } catch { return false; }
};
const entriesOf = (dir) => {
  try { return fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; }
};
const readJson = (f) => {
  try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; }
};

/** The directory named `skill` that holds a SKILL.md, at most 5 levels under `root`. */
function skillUnder(root, skill, depth = 5) {
  if (path.basename(root) === skill && isFile(path.join(root, 'SKILL.md'))) return root;
  if (isFile(path.join(root, skill, 'SKILL.md'))) return path.join(root, skill);
  if (depth === 0) return null;
  for (const e of entriesOf(root)) {
    if (!e.isDirectory() || e.name === 'node_modules' || e.name === '.git') continue;
    const hit = skillUnder(path.join(root, e.name), skill, depth - 1);
    if (hit) return hit;
  }
  return null;
}

function findSkill(skill, { project, home, pluginDir }) {
  const dirs = [
    ...PROJECT_ROOTS.map((r) => path.join(project, r, 'skills', skill)),
    ...HOME_ROOTS.map((r) => path.join(home, r, 'skills', skill)),
  ];
  const direct = dirs.find((d) => isFile(path.join(d, 'SKILL.md')));
  if (direct) return direct;

  const registry = readJson(path.join(pluginDir, 'installed_plugins.json')) || {};
  const plugins = { ...registry, ...(registry.plugins || {}) };
  for (const [key, value] of Object.entries(plugins)) {
    if (!MARKETPLACE[skill](key)) continue;
    for (const entry of [].concat(value)) {
      const hit = entry && typeof entry.installPath === 'string' ? skillUnder(entry.installPath, skill) : null;
      if (hit) return hit;
    }
  }
  return null;
}

/** UI files in the project, counting no further than `limit`. */
function countUiFiles(root, limit) {
  let n = 0;
  const queue = [root];
  while (queue.length && n < limit) {
    const dir = queue.shift();
    for (const e of entriesOf(dir)) {
      if (e.name.startsWith('.')) continue;
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name)) queue.push(path.join(dir, e.name));
      } else if (UI_FILE.test(e.name) && !NOT_UI.test(e.name)) {
        n += 1;
        if (n >= limit) break;
      }
    }
  }
  return n;
}

function designSystemDoc(project) {
  const own = path.join(docsRoot(project), DOCS_LAYOUT.designSystem);
  if (isFile(own)) return path.relative(project, own);
  const master = entriesOf(path.join(project, 'design-system'))
    .map((e) => path.join('design-system', e.name, 'MASTER.md'))
    .find((f) => isFile(path.join(project, f)));
  return master || null;
}

function classify(project) {
  const doc = designSystemDoc(project);
  if (doc) return { isNew: false, why: `design system in ${toPosix(doc)}` };
  const n = countUiFiles(project, NEW_PROJECT_BELOW);
  return n < NEW_PROJECT_BELOW
    ? { isNew: true, why: `${n} UI file(s), no design system document` }
    : { isNew: false, why: `${n} or more UI files` };
}

/** True when some installed provider receives agent files but no agent injection (all but Claude Code). */
function needsRulesFile(project, home) {
  const manifest = readJson(path.join(project, '.codeadd', 'manifest.json')) || readJson(path.join(home, '.codeadd', 'manifest.json'));
  const providers = manifest && Array.isArray(manifest.providers) ? manifest.providers : [];
  return providers.length === 0 || providers.some((p) => p !== 'claude');
}

function designLines({ cwd, env = process.env, home = os.homedir() }) {
  const project = repoTop(cwd);
  const pluginDir = env.CLAUDE_CODE_PLUGIN_CACHE_DIR || path.join(home, '.claude', 'plugins');
  const at = { project, home, pluginDir };
  const data = findSkill(DATA, at);
  const direction = findSkill(DIRECTION, at);
  const { isNew, why } = classify(project);

  const source = data ? [`DESIGN_SOURCE=${DATA} ${data}`] : [];
  const flow = isNew && direction
    ? [`DESIGN_DIRECTION=${DIRECTION} ${direction}`]
    : source.concat(data ? [`DESIGN_SEARCH=${isNew ? 'design-system' : 'gaps'}`] : []);
  const agents = { 'ux-flow-agent': flow, 'ux-layout-agent': [...source], 'ux-agent': [...source] };
  if (needsRulesFile(project, home)) {
    for (const [agent, lines] of Object.entries(agents)) {
      if (!lines.length) continue;
      const file = path.join(RULES_DIR, `${agent}.md`);
      const local = path.relative(project, file);
      lines.push(`DESIGN_RULES=${toPosix(local.startsWith('..') ? file : local)} (read it first and follow it)`);
    }
  }
  const found = [data && DATA, direction && DIRECTION].filter(Boolean);
  return { found, isNew, why, agents };
}

function render({ found, isNew, why, agents }) {
  const out = [`DESIGN_SKILLS=${found.join(',') || 'none'}`, `DESIGN_PROJECT=${isNew ? 'new' : 'existing'} (${why})`];
  for (const [agent, lines] of Object.entries(agents)) out.push(`[${agent}]`, ...(lines.length ? lines : ['(no design line)']));
  return out.join('\n');
}

module.exports = { designLines, render };

if (require.main === module) console.log(render(designLines({ cwd: process.cwd() })));
