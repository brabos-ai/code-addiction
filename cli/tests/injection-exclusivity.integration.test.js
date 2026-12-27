import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const warnSpy = vi.hoisted(() => vi.fn());
vi.mock('@clack/prompts', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, intro: vi.fn(), outro: vi.fn(), log: { ...actual.log, success: vi.fn(), info: vi.fn(), error: vi.fn(), warn: warnSpy } };
});

import { FEATURES, enableFeature, disableFeature } from '../src/features.js';
import { enablePlugin, disablePlugin } from '../src/plugins.js';
import { parseFragmentSections, resolvePlaceholders } from '../src/injection-core.js';
import { PROVIDERS, supportsCommandInjection, commandRelPath } from '../src/providers.js';
import { treeFixture } from './helpers/tree-fixture.js';
import { TOTAL_POINTS } from './helpers/agent-mode-points.js';

/**
 * Exhaustive substitution matrix: every sidecar point, every fragment section,
 * every catalog inject/agent/skill, every provider dest. Enable = the FULL
 * fragment block lands exactly once; disable = byte-identical + block absent.
 */
const ROOT = path.resolve(import.meta.dirname, '..', '..');
const CODEADD = path.join(ROOT, 'framwork', '.codeadd');
const SIDECAR = path.join(CODEADD, 'injection-points.json');
const CATALOG = JSON.parse(fs.readFileSync(path.join(ROOT, 'cli', 'src', 'plugins.json'), 'utf8'));
const FEATURE_NAMES = Object.keys(FEATURES);
const PLUGIN_NAMES = Object.keys(CATALOG).filter((k) => k !== '$schema-doc');
const STALE = {
  stepList: '(TDD feature)',
  dispatch: '**DISPATCH AGENT:**',
  capability: '**Capability:** read-write',
};

const CMD_PROVIDERS = Object.entries(PROVIDERS).filter(([, p]) => supportsCommandInjection(p)).map(([k]) => k);
const SKILL_PROVIDERS = Object.entries(PROVIDERS).filter(([, p]) => p.skillsSubdir).map(([k]) => k);
// Agent INJECTION is gated on agentInjection, not on agentsSubdir: four
// providers now receive agent files, but only Claude receives plugin agent
// fragments (Codex agents are TOML, which the markdown-anchored engine cannot
// address at all). See the agentInjection note in cli/src/providers.js.
const AGENT_PROVIDERS = Object.entries(PROVIDERS).filter(([, p]) => p.agentInjection && p.agentsSubdir).map(([k]) => k);

let tmp;

function lf(s) {
  return s.replace(/\r\n/g, '\n');
}

function snapshot(file) {
  return fs.readFileSync(file, 'utf8');
}

function count(haystack, needle) {
  if (!needle) return 0;
  let n = 0;
  let i = 0;
  while ((i = haystack.indexOf(needle, i)) !== -1) {
    n += 1;
    i += needle.length;
  }
  return n;
}

/** Exact bytes insertBlockAfterAnchor writes (trailing empty line dropped). */
function insertedBlock(body) {
  const lines = lf(body).split('\n');
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines.join('\n');
}

function sidecarPoints() {
  return JSON.parse(fs.readFileSync(SIDECAR, 'utf8')).points;
}

function listFragmentFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith('.md'));
}

function loadSections(filePath) {
  return parseFragmentSections(fs.readFileSync(filePath, 'utf8'));
}

function destOf(providerKey) {
  return PROVIDERS[providerKey].dest;
}

function commandPath(cwd, providerKey, name) {
  const p = PROVIDERS[providerKey];
  return path.join(cwd, p.dest, commandRelPath(p, name));
}

function agentPath(cwd, providerKey, name) {
  const p = PROVIDERS[providerKey];
  return path.join(cwd, p.dest, p.agentsSubdir, `${name}.md`);
}

function skillPath(cwd, providerKey, skill) {
  const p = PROVIDERS[providerKey];
  return path.join(cwd, p.dest, p.skillsSubdir, skill, 'SKILL.md');
}

function builtCommand(providerKey, name) {
  const p = PROVIDERS[providerKey];
  return path.join(ROOT, p.src, commandRelPath(p, name));
}

function builtAgent(providerKey, name) {
  return path.join(ROOT, 'framwork', destOf(providerKey), PROVIDERS[providerKey].agentsSubdir, `${name}.md`);
}

function builtReference(providerKey, name) {
  const p = PROVIDERS[providerKey];
  return path.join(ROOT, p.src, p.skillsSubdir, ...name.split('/'));
}

function referencePath(cwd, providerKey, name) {
  const p = PROVIDERS[providerKey];
  return path.join(cwd, p.dest, p.skillsSubdir, ...name.split('/'));
}

/** Map (namespace, name, owner, section) to its target resource kind/name from the sidecar. */
function sidecarSlotLookup() {
  const map = new Map();
  for (const p of sidecarPoints()) {
    const owner = p.resource.owner || p.resource.name;
    map.set(`${p.namespace}:${p.name}:${p.section}:${owner}`, p.resource);
  }
  return map;
}

function loadFeatureMatrix() {
  const slotMap = sidecarSlotLookup();
  const matrix = [];
  for (const feature of FEATURE_NAMES) {
    const dir = path.join(CODEADD, 'fragments', feature);
    for (const file of listFragmentFiles(dir)) {
      const command = file.replace(/\.md$/, '');
      const sections = loadSections(path.join(dir, file));
      expect(sections.size, `${feature}/${file} parsed 0 sections`).toBeGreaterThan(0);
      for (const [section, body] of sections) {
        const block = insertedBlock(body);
        expect(block.length, `${feature}/${command}:${section} empty block`).toBeGreaterThan(0);
        const res = slotMap.get(`feature:${feature}:${section}:${command}`);
        matrix.push({
          kind: res ? res.kind : 'command',
          namespace: 'feature',
          name: feature,
          resource: res ? res.name : command,
          section,
          block,
        });
      }
    }
  }
  return matrix;
}

function loadPluginMatrix() {
  const slotMap = sidecarSlotLookup();
  const matrix = [];
  for (const plugin of PLUGIN_NAMES) {
    const cmdDir = path.join(CODEADD, 'plugins', plugin, 'fragments');
    for (const file of listFragmentFiles(cmdDir)) {
      const command = file.replace(/\.md$/, '');
      const sections = loadSections(path.join(cmdDir, file));
      expect(sections.size, `${plugin}/${file} parsed 0 sections`).toBeGreaterThan(0);
      for (const [section, body] of sections) {
        const block = insertedBlock(body);
        expect(block.length, `${plugin}/${command}:${section} empty block`).toBeGreaterThan(0);
        const res = slotMap.get(`plugin:${plugin}:${section}:${command}`);
        matrix.push({
          kind: res ? res.kind : 'command',
          namespace: 'plugin',
          name: plugin,
          resource: res ? res.name : command,
          section,
          block,
        });
      }
    }
    const agentDir = path.join(CODEADD, 'plugins', plugin, 'fragments', 'agents');
    for (const file of listFragmentFiles(agentDir)) {
      const agent = file.replace(/\.md$/, '');
      const sections = loadSections(path.join(agentDir, file));
      expect(sections.size, `${plugin}/agents/${file} parsed 0 sections`).toBeGreaterThan(0);
      for (const [section, body] of sections) {
        const block = insertedBlock(body);
        expect(block.length, `${plugin}/${agent}:${section} empty block`).toBeGreaterThan(0);
        matrix.push({
          kind: 'agent',
          namespace: 'plugin',
          name: plugin,
          resource: agent,
          section,
          block,
        });
      }
    }
  }
  return matrix;
}

// Each target carries its provider key, because the block that lands is the
// fragment section RESOLVED for that provider: a `{{skill:...}}` in a fragment
// becomes `.claude/skills/...` in one file and `.opencode/skills/...` in the
// next. Comparing against the raw section pinned the bug this suite used to
// share with the CLI -- the raw placeholder landing in the installed command
// (plan 2026-09-23T193550-PLAN--board-pipeline-phase-statuses, F48).
function targetFiles(cwd, entry) {
  if (entry.kind === 'agent') {
    return AGENT_PROVIDERS.map((k) => ({ key: k, file: agentPath(cwd, k, entry.resource) })).filter((t) => fs.existsSync(t.file));
  }
  if (entry.kind === 'reference') {
    return SKILL_PROVIDERS.map((k) => ({ key: k, file: referencePath(cwd, k, entry.resource) })).filter((t) => fs.existsSync(t.file));
  }
  return CMD_PROVIDERS.map((k) => ({ key: k, file: commandPath(cwd, k, entry.resource) })).filter((t) => fs.existsSync(t.file));
}

function landedBlock(entry, key) {
  return resolvePlaceholders(entry.block, PROVIDERS[key]);
}

function assertBlockOnce(cwd, entries, label) {
  for (const entry of entries) {
    const targets = targetFiles(cwd, entry);
    expect(targets.length, `${label} ${entry.name}:${entry.resource}:${entry.section} has no targets`).toBeGreaterThan(0);
    for (const { key, file } of targets) {
      const n = count(lf(snapshot(file)), landedBlock(entry, key));
      expect(n, `${label} ${path.relative(cwd, file)} ${entry.name}:${entry.section} block-count=${n}`).toBe(1);
    }
  }
}

function assertBlockAbsent(cwd, entries, label) {
  for (const entry of entries) {
    for (const { key, file } of targetFiles(cwd, entry)) {
      const body = lf(snapshot(file));
      expect(body, `${label} ${path.relative(cwd, file)} still has ${entry.name}:${entry.section}`).not.toContain(landedBlock(entry, key));
      // The raw form too: a block that landed unresolved is a block that landed.
      expect(body, `${label} ${path.relative(cwd, file)} still has raw ${entry.name}:${entry.section}`).not.toContain(entry.block);
    }
  }
}

function assertNoStale(cwd, files, label) {
  for (const file of files) {
    const text = snapshot(file);
    expect(text, `${label} ${path.relative(cwd, file)} stale step-list`).not.toContain(STALE.stepList);
    expect(text, `${label} ${path.relative(cwd, file)} stale DISPATCH AGENT`).not.toContain(STALE.dispatch);
    expect(text, `${label} ${path.relative(cwd, file)} stale Capability`).not.toContain(STALE.capability);
  }
}

function stripSkillComments(content) {
  if (!content.includes('<!--')) return content;
  let out = '';
  let i = 0;
  while (i < content.length) {
    const start = content.indexOf('<!--', i);
    if (start === -1) { out += content.slice(i); break; }
    out += content.slice(i, start);
    const end = content.indexOf('-->', start + 4);
    if (end === -1) { i = start + 4; continue; }
    i = end + 3;
  }
  const collapsed = out.replace(/\n{3,}/g, '\n\n');
  return content.endsWith('\n') ? `${collapsed.trimEnd()}\n` : collapsed.trimEnd();
}

function walkSkillFiles(rootDir, sub = '') {
  const dir = sub ? path.join(rootDir, sub) : rootDir;
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = sub ? path.join(sub, entry.name) : entry.name;
    if (entry.isDirectory()) out.push(...walkSkillFiles(rootDir, rel));
    else if (entry.isFile()) out.push(rel);
  }
  return out;
}

function assertSkills(cwd, plugin, present) {
  for (const skill of CATALOG[plugin].skills ?? []) {
    const srcDir = path.join(CODEADD, 'plugins', plugin, 'skills', skill);
    const relFiles = walkSkillFiles(srcDir);
    for (const key of SKILL_PROVIDERS) {
      const destRoot = path.dirname(skillPath(cwd, key, skill));
      if (present) {
        for (const rel of relFiles) {
          const dest = path.join(destRoot, rel);
          expect(fs.existsSync(dest), `${plugin} skill ${skill}/${rel} missing in ${key}`).toBe(true);
          if (rel.endsWith('.md')) {
            const raw = fs.readFileSync(path.join(srcDir, rel), 'utf8');
            const expected = resolvePlaceholders(stripSkillComments(raw), PROVIDERS[key]);
            expect(snapshot(dest), `${plugin} skill ${skill}/${rel} drift in ${key}`).toBe(expected);
          }
        }
      } else {
        expect(fs.existsSync(destRoot), `${plugin} skill ${skill} leftover in ${key}`).toBe(false);
      }
    }
  }
}

function snapshotTree(files) {
  return Object.fromEntries(files.map((f) => [f, snapshot(f)]));
}

/**
 * Environment state, deliberately NOT fixture state.
 *
 * It used to write the catalog inside the per-test project root, which tied it
 * to a directory that now only some tests have. It lives in its own temp dir
 * instead, so every test in the file gets the same forced catalog whether or
 * not it took a fixture, exactly as before.
 */
const CATALOG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'inj-ex-catalog-'));

function forceDetectableCatalog() {
  const catalog = {};
  for (const name of PLUGIN_NAMES) catalog[name] = { ...CATALOG[name], detect: 'node -e "process.exit(0)"' };
  const p = path.join(CATALOG_DIR, 'catalog.json');
  fs.writeFileSync(p, JSON.stringify(catalog, null, 2));
  process.env.CODEADD_PLUGINS_CATALOG = p;
}

function planFiles(cwd) {
  return CMD_PROVIDERS.map((k) => commandPath(cwd, k, 'add-plan')).filter(fs.existsSync);
}

function pointKey(p) {
  return `${p.namespace}:${p.name}:${p.section}:${p.resource.kind}:${p.resource.name}`;
}

/**
 * Every provider directory plus .codeadd — the widest fixture in the suite,
 * which is why it cost ~2.1s per test to build from source. The helper builds
 * it once for the file and copies the template per test instead.
 *
 * The source list is `PROVIDERS` itself, so a provider added or removed there
 * carries into the fixture with no edit here. A src that has not been built is
 * skipped, exactly as the hook this replaces did.
 */
const fixture = treeFixture({
  prefix: 'inj-ex-',
  copy: [
    // optional, and this is the only caller that wants it: a provider whose
    // tree has not been built is a normal state here. The other three
    // consumers let a missing source throw, which is what their headers
    // promise.
    ...Object.values(PROVIDERS).map((meta) => ({ src: meta.src, dest: meta.dest, optional: true })),
    ...Object.values(PROVIDERS).filter((meta) => meta.agentsSrc).map((meta) => ({ src: meta.agentsSrc, dest: meta.agentsDest ?? meta.dest, optional: true })),
    { src: 'framwork/.codeadd', dest: '.codeadd' },
  ],
  manifest: {
    at: '.codeadd/manifest.json',
    data: { version: '0.0.0', providers: Object.keys(PROVIDERS), features: {}, plugins: {}, hashes: {} },
  },
});

/**
 * Called by the three describes whose every test writes to a project root.
 *
 * The fourth describe here — substitution completeness — reads the sidecar,
 * the fragments and the REAL built files, and never opens a copy. It used to
 * pay for one anyway.
 */
function useFixture() {
  beforeEach(() => {
    tmp = fixture.root();
  });
}

beforeEach(() => {
  warnSpy.mockClear();
  forceDetectableCatalog();
});

afterEach(() => {
  delete process.env.CODEADD_PLUGINS_CATALOG;
  fixture.cleanup();
});

afterAll(() => {
  fixture.dispose();
  fs.rmSync(CATALOG_DIR, { recursive: true, force: true });
});

describe('substitution completeness (catalog × fragments × sidecar × built anchors)', () => {
  // 39 -> 40: the docs-pruning feature adds ONE section on add-done (plan
  // 2026-09-07T160328-PLAN--delivery-index, F12-F14).
  // 40 -> 45: feature:qa-pipeline adds FIVE sections on add-review, moving the
  // QA judgement steps under the feature (plan 2026-09-13T153219, F15/F16/F20b).
  // The literal is the guard — it forces a deliberate update whenever the
  // substitution set changes, so it is bumped rather than computed.
  // 45 -> 46: plugin:gitnexus adds graph-build on add-build, whose main session called the graph
  // with no guidance at all.
  // 46 -> 50: feature:board moves add-brainstorm's 4 ticket section(s) into fragments/board/ (2026-09-23T193550-PLAN--board-pipeline-phase-statuses, F6+F7).
  // 50 -> 52: feature:board moves add-new's 2 ticket section(s) into fragments/board/ (2026-09-23T193550-PLAN--board-pipeline-phase-statuses, F8+F9).
  // 52 -> 54: feature:board moves add-plan's 2 ticket section(s) into fragments/board/ (2026-09-23T193550-PLAN--board-pipeline-phase-statuses, F10+F11).
  // 54 -> 57: feature:board moves add-build's 3 ticket section(s) into fragments/board/ (2026-09-23T193550-PLAN--board-pipeline-phase-statuses, F12+F13).
  // 57 -> 60: feature:board moves add-done's 3 ticket section(s) into fragments/board/ (2026-09-23T193550-PLAN--board-pipeline-phase-statuses, F14+F15).
  // 60 -> 62: feature:board adds add-brainstorm's refining and shaped writes (plan 2026-09-23T193550-PLAN--board-pipeline-phase-statuses, F21+F22).
  // 62 -> 64: feature:board adds add-new's board-write permission and its shaped write (plan 2026-09-23T193550-PLAN--board-pipeline-phase-statuses, F23+F24).
  // 64 -> 65: feature:board adds add-plan's planned write (plan 2026-09-23T193550-PLAN--board-pipeline-phase-statuses, F25+F26).
  // 65 -> 66: feature:board adds add-build's in-review write (plan 2026-09-23T193550-PLAN--board-pipeline-phase-statuses, F27+F28).
  // 66 -> 70: feature:board brings add-hotfix in with four sections -- resolve, doing, frontmatter, report (plan 2026-09-23T193550-PLAN--board-pipeline-phase-statuses, F29+F30).
  // 70 -> 71: feature:qa-pipeline adds add-build's next-command section (plan 2026-10-09T114527-PLAN--lighter-product-qa, F2).
  // 71 -> 72: feature:board adds add-build's deferred-minors section (plan 2026-10-11T124512-PLAN--light-review-loop, F7).
  // 72 -> 47: the board feature is removed with its 25 sections (plan 2026-10-29T223023-PLAN--remove-board, F2).
  it('sidecar, fragments, and catalog declare the same substitutions: 47 plus the agent-mode sections', () => {
    const points = sidecarPoints();
    const features = loadFeatureMatrix();
    const plugins = loadPluginMatrix();
    const all = [...features, ...plugins];
    expect(points).toHaveLength(TOTAL_POINTS());
    expect(all).toHaveLength(TOTAL_POINTS());

    const pointKeys = new Set(points.map(pointKey));
    const fragKeys = new Set(all.map((e) => `${e.namespace}:${e.name}:${e.section}:${e.kind}:${e.resource}`));
    expect([...pointKeys].sort()).toEqual([...fragKeys].sort());
  });

  it('FEATURES registry commands match fragment files 1:1', () => {
    for (const [name, meta] of Object.entries(FEATURES)) {
      const files = listFragmentFiles(path.join(CODEADD, 'fragments', name)).map((f) => f.replace(/\.md$/, '')).sort();
      expect(files, name).toEqual([...meta.commands].sort());
    }
  });

  it('plugin catalog injects/agents/skills match fragment and skill trees 1:1', () => {
    for (const plugin of PLUGIN_NAMES) {
      const entry = CATALOG[plugin];
      const cmds = listFragmentFiles(path.join(CODEADD, 'plugins', plugin, 'fragments')).map((f) => f.replace(/\.md$/, '')).sort();
      expect(cmds, `${plugin} injects`).toEqual([...entry.injects].sort());

      const agents = listFragmentFiles(path.join(CODEADD, 'plugins', plugin, 'fragments', 'agents')).map((f) => f.replace(/\.md$/, '')).sort();
      const catalogAgents = (entry.agents ?? []).map((a) => a.agent).sort();
      expect(agents, `${plugin} agents`).toEqual(catalogAgents);

      for (const a of entry.agents ?? []) {
        const sections = [...loadSections(path.join(CODEADD, 'plugins', plugin, 'fragments', 'agents', `${a.agent}.md`)).keys()].sort();
        expect(sections, `${plugin}/${a.agent} sections`).toEqual([...a.sections].sort());
      }

      const skillDirs = fs.existsSync(path.join(CODEADD, 'plugins', plugin, 'skills'))
        ? fs.readdirSync(path.join(CODEADD, 'plugins', plugin, 'skills'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort()
        : [];
      expect(skillDirs, `${plugin} skills`).toEqual([...(entry.skills ?? [])].sort());
    }
  });

  it('every sidecar anchor text exists in the matching built provider file', () => {
    for (const p of sidecarPoints()) {
      const files = p.resource.kind === 'agent'
        ? AGENT_PROVIDERS.map((k) => builtAgent(k, p.resource.name))
        : p.resource.kind === 'reference'
          ? SKILL_PROVIDERS.map((k) => builtReference(k, p.resource.name))
          : CMD_PROVIDERS.map((k) => builtCommand(k, p.resource.name));
      for (const file of files) {
        expect(fs.existsSync(file), `missing built ${file}`).toBe(true);
        const n = count(lf(snapshot(file)), p.anchor.text);
        expect(n, `${path.relative(ROOT, file)} missing anchor for ${pointKey(p)}`).toBeGreaterThanOrEqual(p.anchor.ordinal);
      }
    }
  });
});

describe('feature substitution on real built files', () => {
  useFixture();

  for (const feature of FEATURE_NAMES) {
    it(`${feature}: full block exactly-once, disable byte-identical, re-enable idempotent`, () => {
      const matrix = loadFeatureMatrix().filter((e) => e.name === feature);
      expect(matrix.length).toBeGreaterThan(0);
      const files = [...new Set(matrix.flatMap((e) => targetFiles(tmp, e).map((t) => t.file)))];
      const baseline = snapshotTree(files);

      const { modified } = enableFeature(tmp, feature);
      expect(warnSpy).not.toHaveBeenCalled();
      expect(modified).toBeGreaterThan(0);
      assertBlockOnce(tmp, matrix, `${feature} enable`);
      assertNoStale(tmp, planFiles(tmp), `${feature} enable`);
      const enabled = snapshotTree(files);

      disableFeature(tmp, feature);
      for (const f of files) expect(snapshot(f)).toBe(baseline[f]);
      assertBlockAbsent(tmp, matrix, `${feature} disable`);
      assertNoStale(tmp, planFiles(tmp), `${feature} disable`);

      enableFeature(tmp, feature);
      for (const f of files) expect(snapshot(f)).toBe(enabled[f]);
    });
  }
});

describe('plugin substitution on real built files', () => {
  useFixture();

  for (const plugin of PLUGIN_NAMES) {
    it(`${plugin}: full block exactly-once, skills byte-identical, disable restores`, () => {
      const matrix = loadPluginMatrix().filter((e) => e.name === plugin);
      const hasSlots = Boolean((CATALOG[plugin].injects?.length ?? 0) + (CATALOG[plugin].agents?.length ?? 0));
      if (hasSlots) expect(matrix.length).toBeGreaterThan(0);
      else expect(matrix.length).toBe(0);
      const files = [...new Set(matrix.flatMap((e) => targetFiles(tmp, e).map((t) => t.file)))];
      const baseline = snapshotTree(files);

      const result = enablePlugin(tmp, plugin);
      expect(result.ok).toBe(true);
      expect(warnSpy).not.toHaveBeenCalled();
      if (hasSlots) {
        expect(result.modified + result.agents).toBeGreaterThan(0);
        assertBlockOnce(tmp, matrix, `${plugin} enable`);
      } else {
        expect(result.modified + result.agents).toBe(0);
        expect(result.skills).toBeGreaterThan(0);
      }
      assertSkills(tmp, plugin, true);

      disablePlugin(tmp, plugin);
      for (const f of files) expect(snapshot(f)).toBe(baseline[f]);
      assertBlockAbsent(tmp, matrix, `${plugin} disable`);
      assertSkills(tmp, plugin, false);
    }, 30000);
  }
});

describe('combined substitution and sibling isolation', () => {
  useFixture();

  it('every full block lands exactly once when every feature and plugin is enabled', () => {
    const features = loadFeatureMatrix();
    const plugins = loadPluginMatrix();
    expect(features.length + plugins.length).toBe(TOTAL_POINTS());

    for (const f of FEATURE_NAMES) enableFeature(tmp, f);
    for (const p of PLUGIN_NAMES) expect(enablePlugin(tmp, p).ok).toBe(true);
    expect(warnSpy).not.toHaveBeenCalled();
    assertBlockOnce(tmp, [...features, ...plugins], 'all-on');
    assertNoStale(tmp, planFiles(tmp), 'all-on');
    for (const p of PLUGIN_NAMES) assertSkills(tmp, p, true);
  }, 60000);

  it('disabling one namespace removes only its full blocks', () => {
    const features = loadFeatureMatrix();
    const plugins = loadPluginMatrix();
    for (const f of FEATURE_NAMES) enableFeature(tmp, f);
    for (const p of PLUGIN_NAMES) enablePlugin(tmp, p);

    disableFeature(tmp, 'tdd');
    assertBlockAbsent(tmp, features.filter((e) => e.name === 'tdd'), 'tdd off');
    assertBlockOnce(tmp, [...features.filter((e) => e.name !== 'tdd'), ...plugins], 'siblings after tdd off');
  }, 60000);

  it('reversed enable order still lands every full block exactly once', () => {
    const all = [...loadFeatureMatrix(), ...loadPluginMatrix()];
    for (const p of [...PLUGIN_NAMES].reverse()) enablePlugin(tmp, p);
    for (const f of [...FEATURE_NAMES].reverse()) enableFeature(tmp, f);
    expect(warnSpy).not.toHaveBeenCalled();
    assertBlockOnce(tmp, all, 'reversed enable');
  }, 60000);
});

describe('reversed enable order is byte-identical', () => {
  useFixture();

  function installedPlan(order) {
    const cwd = fixture.root();
    for (const name of order) enableFeature(cwd, name);
    const file = commandPath(cwd, 'claude', 'add-plan');
    return fs.readFileSync(file, 'utf8');
  }

  it('tdd-then-qa and qa-then-tdd produce the same add-plan bytes, with tdd before qa', () => {
    const tddThenQa = installedPlan(['tdd-pipeline', 'qa-pipeline']);
    const qaThenTdd = installedPlan(['qa-pipeline', 'tdd-pipeline']);
    expect(qaThenTdd).toBe(tddThenQa);
    const tdd = tddThenQa.indexOf('STEP tdd-pipeline.test-spec');
    const qa = tddThenQa.indexOf('STEP qa-pipeline.qa-spec');
    expect(tdd).toBeGreaterThan(-1);
    expect(tdd).toBeLessThan(qa);
  });
});
