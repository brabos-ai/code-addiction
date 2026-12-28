import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

// Capture the fail-loud warning channel: any anchor miss/drift logs a warning.
const warnSpy = vi.hoisted(() => vi.fn());
vi.mock('@clack/prompts', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, intro: vi.fn(), outro: vi.fn(), log: { ...actual.log, success: vi.fn(), info: vi.fn(), error: vi.fn(), warn: warnSpy } };
});

import { FEATURES, enableFeature, disableFeature } from '../src/features.js';
import { enablePlugin, disablePlugin } from '../src/plugins.js';
import { treeFixture } from './helpers/tree-fixture.js';

/**
 * End-to-end: round-trip the REAL build outputs (built Claude provider dir +
 * .codeadd source incl. the emitted sidecar) through enable → disable and assert
 * byte-identical restore. This is the integration proof that the marker-free
 * sidecar mechanism wires together build → install shape → injection correctly.
 *
 * Requires `node scripts/build.js` to have produced framwork/.claude +
 * framwork/.codeadd/injection-points.json (CI builds before testing).
 */
const ROOT = path.resolve(import.meta.dirname, '..', '..');
const CODEADD = path.join(ROOT, 'framwork', '.codeadd');
const SIDECAR = path.join(CODEADD, 'injection-points.json');

let tmp;

function snapshot(file) {
  return fs.readFileSync(file, 'utf8');
}

const fixture = treeFixture({
  prefix: 'inj-rt-',
  copy: [
    { src: 'framwork/.claude', dest: '.claude' },
    { src: 'framwork/.codeadd', dest: '.codeadd' },
  ],
  manifest: {
    at: '.codeadd/manifest.json',
    data: { version: '0.0.0', providers: ['claude'], features: {}, plugins: {}, hashes: {} },
  },
});

// Every test here opens the root, so the hook stays where it was. What changed
// is that it copies a template built once for the file, instead of re-reading
// the source tree on each of them.
beforeEach(() => {
  warnSpy.mockClear();
  tmp = fixture.root();
});

afterEach(() => {
  delete process.env.CODEADD_PLUGINS_CATALOG;
  fixture.cleanup();
});

afterAll(() => fixture.dispose());

const sidecarPoints = () => JSON.parse(fs.readFileSync(SIDECAR, 'utf8')).points;

const pointTargetPath = (cwd, p) => (
  p.resource.kind === 'reference'
    ? path.join(cwd, '.claude', 'skills', ...p.resource.name.split('/'))
    : path.join(cwd, '.claude', 'commands', `${p.resource.name}.md`)
);

describe('feature injection round-trip on real built files', () => {
  for (const feature of Object.keys(FEATURES)) {
    it(`${feature}: enable injects, never misses an anchor, disable restores byte-identically`, () => {
      // All command or reference files carrying a sidecar point for this feature.
      const targets = [
        ...new Set(
          sidecarPoints()
            .filter((p) => p.namespace === 'feature' && p.name === feature && (p.resource.kind === 'command' || p.resource.kind === 'reference'))
            .map((p) => pointTargetPath(tmp, p)),
        ),
      ].filter(fs.existsSync);
      expect(targets.length).toBeGreaterThan(0);
      const before = Object.fromEntries(targets.map((f) => [f, snapshot(f)]));

      const { modified } = enableFeature(tmp, feature);
      expect(warnSpy).not.toHaveBeenCalled(); // no anchor miss/drift — every available fragment injected
      expect(modified).toBeGreaterThan(0); // injection actually happened
      // Any file that changed must be marker-free.
      for (const f of targets) if (snapshot(f) !== before[f]) expect(snapshot(f)).not.toContain('<!--');

      disableFeature(tmp, feature);
      for (const f of targets) expect(snapshot(f)).toBe(before[f]); // byte-identical restore
    });
  }
});

describe('gitnexus plugin injection round-trip on real built files', () => {
  function forceDetectableCatalog() {
    const real = JSON.parse(fs.readFileSync(path.join(ROOT, 'cli', 'src', 'plugins.json'), 'utf8'));
    const entry = { ...real.gitnexus, detect: 'node -e "process.exit(0)"' };
    const p = path.join(tmp, 'catalog.json');
    fs.writeFileSync(p, JSON.stringify({ gitnexus: entry }, null, 2));
    process.env.CODEADD_PLUGINS_CATALOG = p;
  }

  it('enable injects into commands + agents, disable restores byte-identically', () => {
    forceDetectableCatalog();
    const points = sidecarPoints().filter((p) => p.namespace === 'plugin' && p.name === 'gitnexus');
    const cmdTargets = [...new Set(points.filter((p) => p.resource.kind === 'command' || p.resource.kind === 'reference').map((p) => pointTargetPath(tmp, p)))];
    const agentTargets = [...new Set(points.filter((p) => p.resource.kind === 'agent').map((p) => path.join(tmp, '.claude', 'agents', `${p.resource.name}.md`)))];
    expect(cmdTargets.length).toBeGreaterThan(0);
    expect(agentTargets.length).toBeGreaterThan(0);

    const before = Object.fromEntries([...cmdTargets, ...agentTargets].map((f) => [f, snapshot(f)]));

    const result = enablePlugin(tmp, 'gitnexus');
    expect(warnSpy).not.toHaveBeenCalled(); // no anchor miss/drift on any of the 8 agents + commands
    expect(result.ok).toBe(true);
    expect(result.modified).toBe(cmdTargets.length);
    expect(result.agents).toBe(agentTargets.length);
    for (const f of [...cmdTargets, ...agentTargets]) {
      expect(snapshot(f)).not.toBe(before[f]); // actually injected
      expect(snapshot(f)).not.toContain('<!--'); // marker-free
    }

    disablePlugin(tmp, 'gitnexus');
    for (const f of [...cmdTargets, ...agentTargets]) expect(snapshot(f)).toBe(before[f]);
  }, 30000);
});

// ─── plan 2026-11-16T205432-PLAN--gitnexus-integration — L3 combination matrix ───
describe('gitnexus + playwright on add-review (L3)', () => {
  const claude = (...p) => path.join(tmp, '.claude', ...p);
  const REVIEW = () => claude('commands', 'add-review.md');
  const GN_COMMANDS = ['add-plan', 'add-hotfix', 'add-diagnose', 'add-review'];
  const count = (text, needle) => text.split(needle).length - 1;

  function detectableCatalog(names) {
    const real = JSON.parse(fs.readFileSync(path.join(ROOT, 'cli', 'src', 'plugins.json'), 'utf8'));
    const cat = Object.fromEntries(names.map((n) => [n, { ...real[n], detect: 'node -e "process.exit(0)"' }]));
    const p = path.join(tmp, 'catalog.json');
    fs.writeFileSync(p, JSON.stringify(cat, null, 2));
    process.env.CODEADD_PLUGINS_CATALOG = p;
  }

  it('L3.1 plugin off: no GitNexus text in the four commands or the reviewer', () => {
    for (const c of GN_COMMANDS) expect(snapshot(claude('commands', `${c}.md`)), c).not.toMatch(/gitnexus/i);
    expect(snapshot(claude('agents', 'reviewer-agent.md'))).not.toMatch(/gitnexus/i);
  });

  it('L3.2 plugin on: each section lands exactly once', () => {
    detectableCatalog(['gitnexus']);
    expect(enablePlugin(tmp, 'gitnexus').ok).toBe(true);
    for (const c of GN_COMMANDS) {
      const t = snapshot(claude('commands', `${c}.md`));
      expect(count(t, '`gitnexus status --json`'), `${c} graph-fresh`).toBe(1);
    }
    const review = snapshot(REVIEW());
    expect(count(review, '**Ask the graph what the whole diff affects')).toBe(1);
  });

  it('L3.3 shared resource: gitnexus and playwright both land on add-review once each', () => {
    detectableCatalog(['gitnexus', 'playwright']);
    enablePlugin(tmp, 'gitnexus');
    enablePlugin(tmp, 'playwright');
    const t = snapshot(REVIEW());
    expect(count(t, '`gitnexus status --json`')).toBe(1);
    expect(count(t, '**Ask the graph what the whole diff affects')).toBe(1);
    expect(t).toMatch(/playwright/i);
  });

  it('L3.4 partial disable leaves the playwright section byte-identical', () => {
    detectableCatalog(['gitnexus', 'playwright']);
    enablePlugin(tmp, 'playwright');
    const onlyPlaywright = snapshot(REVIEW());
    enablePlugin(tmp, 'gitnexus');
    disablePlugin(tmp, 'gitnexus');
    expect(snapshot(REVIEW())).toBe(onlyPlaywright);
  });

  it('L3.5 order independence', () => {
    detectableCatalog(['gitnexus', 'playwright']);
    enablePlugin(tmp, 'playwright');
    enablePlugin(tmp, 'gitnexus');
    const ab = snapshot(REVIEW());
    disablePlugin(tmp, 'gitnexus');
    disablePlugin(tmp, 'playwright');
    enablePlugin(tmp, 'gitnexus');
    enablePlugin(tmp, 'playwright');
    expect(snapshot(REVIEW())).toBe(ab);
  }, 30000);

  it('L3.6 full round-trip restores the pristine bytes', () => {
    detectableCatalog(['gitnexus', 'playwright']);
    const files = [REVIEW(), ...GN_COMMANDS.map((c) => claude('commands', `${c}.md`)), claude('agents', 'reviewer-agent.md')];
    const before = Object.fromEntries(files.map((f) => [f, snapshot(f)]));
    enablePlugin(tmp, 'gitnexus');
    enablePlugin(tmp, 'playwright');
    disablePlugin(tmp, 'gitnexus');
    disablePlugin(tmp, 'playwright');
    for (const f of files) expect(snapshot(f)).toBe(before[f]);
  }, 30000);
});
