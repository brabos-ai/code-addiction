import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const { SIDECARS } = createRequire(import.meta.url)('../../scripts/build.js');

/**
 * Release packaging guard.
 *
 * The release ZIP is assembled by the "Package framework zip" step in
 * .github/workflows/release.yml via a `for subdir in <list>; do ... zip` loop.
 * Only the directories named in that list ship to users. The installer then
 * copies everything under `framwork/.codeadd/` from the ZIP, so any post-install
 * runtime asset dir under `.codeadd/` that is omitted from the packaging list is
 * silently never delivered.
 *
 * Regression: `.codeadd/plugins` was missing from the list, so `plugins enable`
 * found no fragments/skills and no-op'd (0 commands, 0 skills). This locks the
 * runtime `.codeadd/*` dirs into the packaging list.
 */
const ROOT = path.resolve(import.meta.dirname, '..', '..');
const RELEASE_WORKFLOW = path.join(ROOT, '.github', 'workflows', 'release.yml');
const CATALOG = path.join(ROOT, 'cli', 'src', 'plugins.json');

/**
 * Extract the token list from the packaging `for subdir in <list>; do` loop.
 * @returns {string[]}
 */
function packagedSubdirs() {
  const yml = fs.readFileSync(RELEASE_WORKFLOW, 'utf8');
  const match = yml.match(/for subdir in ([^;]+); do/);
  if (!match) throw new Error('packaging loop `for subdir in ...; do` not found in release.yml');
  return match[1].trim().split(/\s+/);
}

describe('release packaging', () => {
  it('ships every provider dir declared in provider-map.json (dir, commandsDir and agentsDir)', () => {
    // Regression: zcode's agentsDir (framwork/.zcode) shipped a provider entry
    // and a real build output directory with no packaging-list entry, so the
    // release ZIP would silently never carry ZCode's agent files.
    const map = JSON.parse(fs.readFileSync(path.join(ROOT, 'framwork', 'provider-map.json'), 'utf8'));
    const subdirs = packagedSubdirs();
    for (const [key, p] of Object.entries(map.providers)) {
      for (const dirField of [p.dir, p.commandsDir, p.agentsDir]) {
        if (!dirField) continue;
        const subdir = `.${dirField.replace(/^framwork\/\./, '')}`;
        expect(subdirs, `provider ${key}'s ${subdir} missing from release.yml packaging list`).toContain(subdir);
      }
    }
  });

  it('does not package the legacy .agent dir — nothing builds it any more', () => {
    expect(packagedSubdirs()).not.toContain('.agent');
  });

  it('ships every post-install runtime .codeadd/* dir', () => {
    const subdirs = packagedSubdirs();
    // These hold assets consumed AFTER install (not build-source compiled into
    // provider dirs). Each must be in the ZIP or the feature breaks at runtime.
    for (const required of ['.codeadd/scripts', '.codeadd/fragments', '.codeadd/templates', '.codeadd/plugins', '.codeadd/agent-mode']) {
      expect(subdirs, `release.yml packaging list missing ${required}`).toContain(required);
    }
  });

  it('keeps framwork/.codeadd/agent-mode/ slimmed to result.schema.json only and excludes root agent-mode/ from release.yml', () => {
    const agentModeDir = path.join(ROOT, 'framwork', '.codeadd', 'agent-mode');
    const entries = [];
    const walk = (dir) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) walk(full);
        else entries.push(path.relative(agentModeDir, full).split(path.sep).join('/'));
      }
    };
    walk(agentModeDir);
    expect(entries).toEqual(['result.schema.json']);

    const yml = fs.readFileSync(RELEASE_WORKFLOW, 'utf8');
    const zipLine = yml.match(/zip -r[^\n]+/)?.[0] ?? '';
    expect(zipLine).toContain('$DIRS');
    expect(zipLine).not.toContain('agent-mode/');
    for (const subdir of packagedSubdirs()) {
      expect(subdir.startsWith('.')).toBe(true);
    }
    expect(yml).not.toMatch(/\bzip\b[^\n]*\sagent-mode\b/);
  });

  it('ships .codeadd/plugins whenever the catalog defines plugins', () => {
    const raw = JSON.parse(fs.readFileSync(CATALOG, 'utf8'));
    const { '$schema-doc': _doc, ...plugins } = raw;
    if (Object.keys(plugins).length === 0) return; // no plugins → nothing to ship
    expect(packagedSubdirs()).toContain('.codeadd/plugins');
  });

  /**
   * Every build-emitted sidecar must reach BOTH of its non-JS consumers.
   *
   * These levels are DERIVED from `SIDECARS` in scripts/build.js — the build's
   * own list — and never from names written here. That distinction is the whole
   * point. Commit 56bc22d fixed "the registry has three consumers, and the build
   * only checked two"; a test that enumerates sidecar names is that same bug
   * rewritten, because adding a fourth sidecar leaves it green while the file
   * ships to nobody and dirties every working tree.
   *
   * A sidecar is a single file, not a subdir, so the `for subdir` loop never
   * sweeps it up: each needs an explicit line in release.yml and in
   * framwork/.gitignore.
   */
  it('ships every build-emitted sidecar in the release zip', () => {
    const yml = fs.readFileSync(RELEASE_WORKFLOW, 'utf8');

    expect(SIDECARS.length).toBeGreaterThan(0);
    for (const name of SIDECARS) {
      expect(yml, `release.yml does not package ${name} — it would ship to nobody`)
        .toContain(`framwork/.codeadd/${name}`);
    }
  });

  it('gitignores every build-emitted sidecar', () => {
    const ignore = fs.readFileSync(path.join(ROOT, 'framwork', '.gitignore'), 'utf8')
      .split('\n').map((l) => l.trim());

    for (const name of SIDECARS) {
      expect(ignore, `framwork/.gitignore does not ignore ${name} — every build dirties the tree`)
        .toContain(`.codeadd/${name}`);
    }
  });

  it('the sidecar list matches what the build actually emitted, both ways', () => {
    // Guards the guard, against the BUILD OUTPUT rather than build.js source.
    // An earlier version of this level searched the source for each name and was
    // vacuous: the SIDECARS array itself contains them, so a bogus entry
    // satisfied its own check. Proven by adding a fake fourth sidecar — the two
    // levels above failed and this one passed.
    //
    // Requires `node scripts/build.js` to have run, which CI does before
    // `npm test` and which build-contracts.test.js already relies on.
    const dir = path.join(ROOT, 'framwork', '.codeadd');

    for (const name of SIDECARS) {
      expect(fs.existsSync(path.join(dir, name)), `the build never emitted ${name}`).toBe(true);
    }

    // The other direction: a sidecar the build writes but SIDECARS omits would
    // leave the packaging and gitignore levels checking the wrong set.
    const emitted = fs.readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isFile() && e.name.endsWith('.json'))
      .map((e) => e.name);

    expect(emitted.sort()).toEqual([...SIDECARS].sort());
  });

  it('runs the tests on an unmutated tree, before the --package build', () => {
    // Regression (v1.9.0): `build.js --package` resolves {{doc-schema}} in the
    // trees that ship unbuilt, and the Release workflow ran it BEFORE `npm test`,
    // so the schema/token tests saw the mutated checkout and failed.
    const yml = fs.readFileSync(RELEASE_WORKFLOW, 'utf8');
    const runs = [...yml.matchAll(/^\s+run:\s*(.+)$/gm)].map((m) => m[1].trim());
    const at = (re) => runs.findIndex((cmd) => re.test(cmd));

    const tests = at(/^npm test$/);
    const pkg = at(/^node scripts\/build\.js --package$/);
    const plain = at(/^node scripts\/build\.js$/);

    expect(tests, 'no `npm test` step in release.yml').toBeGreaterThanOrEqual(0);
    expect(pkg, 'no `build.js --package` step in release.yml').toBeGreaterThanOrEqual(0);
    expect(tests, '`npm test` must run BEFORE `build.js --package`').toBeLessThan(pkg);
    expect(plain, 'a plain `build.js` (as CI runs) must precede the tests').toBeGreaterThanOrEqual(0);
    expect(plain).toBeLessThan(tests);
    expect(at(/^npm run test:package$/), 'smoke test must follow the --package build').toBeGreaterThan(pkg);
  });
});
