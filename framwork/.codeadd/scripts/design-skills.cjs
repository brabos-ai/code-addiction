#!/usr/bin/env node
'use strict';
// ============================================
// DESIGN-SKILLS (native)
// Finds the skill of the `design` plugin, frontend-design, and prints the exact
// line @ux-flow-agent's prompt carries in /add-plan. The model copies; it does
// not search for the skill and does not decide whether it applies.
// ============================================
// Usage:  node .codeadd/scripts/design-skills.cjs        (from the project root)
// Output: DESIGN_SKILLS=<frontend-design|none>
//         DESIGN_PROJECT=<new|existing> (<why>)
//         DESIGN_NOTICE=<text for the user>, only when the skill is missing and
//         the project is new, the one case where it would have applied
//         then `[ux-flow-agent]`, followed by its lines, or by `(no design line)`.
// Exit:   0 always. No skill found is a normal answer, not an error.
//
// WHAT @ux-flow-agent GETS
//   new project, skill found     DESIGN_DIRECTION: the skill decides style, color
//                                and type
//   existing project             nothing: the project has its own look
//   a line, when an installed provider gets no agent injection:
//                                DESIGN_RULES=<file>, the same rules Claude Code
//                                injects into the agent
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

const SKILL = 'frontend-design';
const AGENT = 'ux-flow-agent';
const PROJECT_ROOTS = ['.claude', '.cursor', '.agents', '.agent', '.opencode', '.zcode'];
const HOME_ROOTS = ['.claude', '.cursor', '.agents', '.zcode', '.config/opencode'];
const MARKETPLACE = [`${SKILL}@`, 'example-skills@anthropic-agent-skills'];
const NOTICE =
  `The design plugin is on, but the ${SKILL} skill it needs is not installed, so this plan used the framework's default design. ` +
  `Install it with \`npx skills add anthropics/skills --skill ${SKILL}\`, or run /add-setup. ui-ux-pro-max is no longer used.`;
const NEW_PROJECT_BELOW = 5;
const UI_FILE = /\.(tsx|jsx|vue|svelte|astro|html|ejs|hbs|erb|twig|cshtml|razor)$|\.blade\.php$/i;
const NOT_UI = /\.(test|spec|stories)\.[a-z]+$/i;
const SKIP_DIRS = new Set(['node_modules', 'dist', 'build', 'out', 'coverage', 'vendor', 'target', 'tmp']);
const RULES_FILE = path.resolve(__dirname, '..', 'plugins', 'design', 'fragments', 'agents', `${AGENT}.md`);

const isFile = (f) => {
  try { return fs.statSync(f).isFile(); } catch { return false; }
};
const entriesOf = (dir) => {
  try { return fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; }
};
const readJson = (f) => {
  try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; }
};

/** The skill's directory, one that holds a SKILL.md, at most 5 levels under `root`. */
function skillUnder(root, depth = 5) {
  if (path.basename(root) === SKILL && isFile(path.join(root, 'SKILL.md'))) return root;
  if (isFile(path.join(root, SKILL, 'SKILL.md'))) return path.join(root, SKILL);
  if (depth === 0) return null;
  for (const e of entriesOf(root)) {
    if (!e.isDirectory() || e.name === 'node_modules' || e.name === '.git') continue;
    const hit = skillUnder(path.join(root, e.name), depth - 1);
    if (hit) return hit;
  }
  return null;
}

function findSkill({ project, home, pluginDir }) {
  const dirs = [
    ...PROJECT_ROOTS.map((r) => path.join(project, r, 'skills', SKILL)),
    ...HOME_ROOTS.map((r) => path.join(home, r, 'skills', SKILL)),
  ];
  const direct = dirs.find((d) => isFile(path.join(d, 'SKILL.md')));
  if (direct) return direct;

  const registry = readJson(path.join(pluginDir, 'installed_plugins.json')) || {};
  const plugins = { ...registry, ...(registry.plugins || {}) };
  for (const [key, value] of Object.entries(plugins)) {
    if (!MARKETPLACE.some((prefix) => key.startsWith(prefix))) continue;
    for (const entry of [].concat(value)) {
      const hit = entry && typeof entry.installPath === 'string' ? skillUnder(entry.installPath) : null;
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
  const dir = findSkill({ project, home, pluginDir });
  const { isNew, why } = classify(project);

  const lines = isNew && dir ? [`DESIGN_DIRECTION=${SKILL} ${dir}`] : [];
  if (lines.length && needsRulesFile(project, home)) {
    const local = path.relative(project, RULES_FILE);
    lines.push(`DESIGN_RULES=${toPosix(local.startsWith('..') ? RULES_FILE : local)} (read it first and follow it)`);
  }
  return { found: Boolean(dir), isNew, why, lines };
}

function render({ found, isNew, why, lines }) {
  const out = [`DESIGN_SKILLS=${found ? SKILL : 'none'}`, `DESIGN_PROJECT=${isNew ? 'new' : 'existing'} (${why})`];
  if (isNew && !found) out.push(`DESIGN_NOTICE=${NOTICE}`);
  return out.concat(`[${AGENT}]`, lines.length ? lines : '(no design line)').join('\n');
}

module.exports = { designLines, render };

if (require.main === module) console.log(render(designLines({ cwd: process.cwd() })));
