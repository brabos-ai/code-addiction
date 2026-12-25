import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { installDocsRoot } from './helpers/brownfield-fixture.js';

vi.mock('@clack/prompts', () => ({
  intro: vi.fn(),
  outro: vi.fn(),
  spinner: () => ({ start: vi.fn(), stop: vi.fn() }),
  log: { success: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn(), message: vi.fn() },
}));

import {
  MIGRATIONS,
  LEGACY_ORPHANS,
  allMigrationIds,
  pendingMigrations,
  runMigrations,
  migrate,
  retireBoard,
  moveDesignToFrontendDesign,
} from '../src/migrations.js';

let tmpDir;
const log = {};

/** Minimal installed project: .codeadd plus the given provider dests. */
function seedProject(dests = ['.claude', '.opencode']) {
  fs.mkdirSync(path.join(tmpDir, '.codeadd'), { recursive: true });
  installDocsRoot(tmpDir);
  return dests.map((dest, i) => ({ key: `p${i}`, dest }));
}

function writeManifestFile(dir, data) {
  const addDir = path.join(dir, '.codeadd');
  fs.mkdirSync(addDir, { recursive: true });
  fs.writeFileSync(path.join(addDir, 'manifest.json'), JSON.stringify(data, null, 2) + '\n', 'utf8');
}

function readManifestFile(dir) {
  return JSON.parse(fs.readFileSync(path.join(dir, '.codeadd', 'manifest.json'), 'utf8'));
}

/** Plant the legacy orphan under .codeadd and every provider dest. */
function plantOrphan(dests) {
  const planted = [];
  for (const base of ['.codeadd', ...dests]) {
    const full = path.join(tmpDir, base, LEGACY_ORPHANS[0]);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, '// orphan');
    planted.push(full);
  }
  return planted;
}

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codeadd-migrations-'));
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// L1 — Unit
// ---------------------------------------------------------------------------

describe('pendingMigrations (L1.2)', () => {
  it('returns every registry id when the ledger is absent', () => {
    expect(pendingMigrations(undefined).map((m) => m.id)).toEqual(allMigrationIds());
  });

  it('returns every registry id when the ledger is empty', () => {
    expect(pendingMigrations([]).map((m) => m.id)).toEqual(allMigrationIds());
  });

  it('returns every registry id when the ledger is an unknown shape', () => {
    for (const junk of [null, 'nope', 42, {}]) {
      expect(pendingMigrations(junk).map((m) => m.id)).toEqual(allMigrationIds());
    }
  });

  it('returns nothing when every id is already recorded', () => {
    expect(pendingMigrations(allMigrationIds())).toEqual([]);
  });

  it('ignores unknown ids in the ledger without dropping real pending ones', () => {
    expect(pendingMigrations(['9999-not-a-migration']).map((m) => m.id)).toEqual(allMigrationIds());
  });
});

describe('execution order (L1.3)', () => {
  it('follows id order regardless of registry array order', () => {
    const shuffled = [
      { id: '0003-c', description: 'c', run: () => ({}) },
      { id: '0001-a', description: 'a', run: () => ({}) },
      { id: '0002-b', description: 'b', run: () => ({}) },
    ];
    const ran = [];
    const registry = shuffled.map((m) => ({ ...m, run: () => { ran.push(m.id); return {}; } }));
    runMigrations({ cwd: tmpDir, providers: [] }, [], { registry });
    expect(ran).toEqual(['0001-a', '0002-b', '0003-c']);
  });
});

describe('dry run (L1.4)', () => {
  it('reports the same pending set and writes nothing to disk', () => {
    const providers = seedProject();
    const planted = plantOrphan(providers.map((p) => p.dest));

    const result = runMigrations({ cwd: tmpDir, providers }, [], { dryRun: true });

    expect(result.pending).toEqual(allMigrationIds());
    expect(result.applied).toEqual([]);
    for (const file of planted) expect(fs.existsSync(file)).toBe(true);
  });
});

describe('failure isolation (L1.5)', () => {
  it('reports a throwing migration as failed, does not record it, and keeps going', () => {
    const ran = [];
    const registry = [
      { id: '0001-boom', description: 'throws', run: () => { throw new Error('boom'); } },
      { id: '0002-ok', description: 'fine', run: () => { ran.push('0002-ok'); return {}; } },
    ];

    const result = runMigrations({ cwd: tmpDir, providers: [] }, [], { registry });

    expect(result.failed.map((f) => f.id)).toEqual(['0001-boom']);
    expect(result.applied).toEqual(['0002-ok']);
    expect(result.applied).not.toContain('0001-boom');
    expect(ran).toEqual(['0002-ok']);
  });

  it('never throws out of runMigrations even when every migration throws', () => {
    const registry = [{ id: '0001-boom', description: 'x', run: () => { throw new Error('boom'); } }];
    expect(() => runMigrations({ cwd: tmpDir, providers: [] }, [], { registry })).not.toThrow();
  });
});

describe('0001-prune-legacy-orphans (L1.6, L1.7)', () => {
  it('removes the legacy orphan from .codeadd and from each provider dir', () => {
    const providers = seedProject(['.claude', '.opencode', '.cursor']);
    const planted = plantOrphan(providers.map((p) => p.dest));

    const result = runMigrations({ cwd: tmpDir, providers }, []);

    for (const file of planted) expect(fs.existsSync(file)).toBe(false);
    expect(result.applied).toContain('0001-prune-legacy-orphans');
  });

  it('is a no-op that still records as applied when the file is already absent', () => {
    const providers = seedProject();
    const result = runMigrations({ cwd: tmpDir, providers }, []);
    expect(result.applied).toContain('0001-prune-legacy-orphans');
    expect(result.failed).toEqual([]);
  });

  it('performs work only on the first pass (L1.7)', () => {
    const providers = seedProject();
    plantOrphan(providers.map((p) => p.dest));

    const first = runMigrations({ cwd: tmpDir, providers }, []);
    const second = runMigrations({ cwd: tmpDir, providers }, first.applied);

    expect(first.changes.length).toBeGreaterThan(0);
    expect(second.applied).toEqual([]);
    expect(second.changes).toEqual([]);
  });

  it('targets an explicit path list, never a glob', () => {
    expect(Array.isArray(LEGACY_ORPHANS)).toBe(true);
    for (const p of LEGACY_ORPHANS) {
      expect(p).not.toMatch(/[*?[\]]/);
    }
  });

  it('leaves neighbouring files in the same directory untouched', () => {
    const providers = seedProject();
    plantOrphan(providers.map((p) => p.dest));
    const neighbour = path.join(tmpDir, '.claude', 'skills', 'add-skill-creator', 'SKILL.md');
    fs.writeFileSync(neighbour, '# keep me');

    runMigrations({ cwd: tmpDir, providers }, []);

    expect(fs.existsSync(neighbour)).toBe(true);
  });
});

describe('allMigrationIds (L1.8)', () => {
  it('matches the registry exactly', () => {
    expect(allMigrationIds()).toEqual(MIGRATIONS.map((m) => m.id));
  });

  it('is sorted, so ledger order never depends on array order', () => {
    expect(allMigrationIds()).toEqual([...allMigrationIds()].sort());
  });

  it('has no duplicate ids', () => {
    expect(new Set(allMigrationIds()).size).toBe(allMigrationIds().length);
  });
});

describe('ctx contract (L1.9)', () => {
  it('passes exactly { cwd, providers } to each migration', () => {
    let seen = null;
    const registry = [{ id: '0001-x', description: 'x', run: (ctx) => { seen = ctx; return {}; } }];
    const providers = seedProject();

    runMigrations({ cwd: tmpDir, providers }, [], { registry });

    expect(Object.keys(seen).sort()).toEqual(['cwd', 'providers']);
    expect(seen.cwd).toBe(tmpDir);
    expect(seen.providers).toBe(providers);
  });
});

// ---------------------------------------------------------------------------
// L2.9 / L2.10 — the manual command path
// ---------------------------------------------------------------------------

describe('migrate command (L2.9, L2.10)', () => {
  it('--list reports without mutating the manifest (L2.9)', async () => {
    const providers = seedProject();
    plantOrphan(providers.map((p) => p.dest));
    writeManifestFile(tmpDir, { version: '0.7.2', providers: [], files: [] });
    const before = fs.readFileSync(path.join(tmpDir, '.codeadd', 'manifest.json'), 'utf8');

    await migrate(tmpDir, ['--list']);

    expect(fs.readFileSync(path.join(tmpDir, '.codeadd', 'manifest.json'), 'utf8')).toBe(before);
  });

  it('--dry-run leaves the orphan and the ledger alone', async () => {
    const providers = seedProject();
    const planted = plantOrphan(providers.map((p) => p.dest));
    writeManifestFile(tmpDir, { version: '0.7.2', providers: [], files: [] });

    await migrate(tmpDir, ['--dry-run']);

    for (const f of planted) expect(fs.existsSync(f)).toBe(true);
    expect(readManifestFile(tmpDir).migrations ?? []).toEqual([]);
  });

  it('runs pending migrations on a project already at the latest version (L2.10)', async () => {
    const providers = seedProject(['.claude']);
    const planted = plantOrphan(['.claude']);
    // Version matches the newest release: `update` would early-return here.
    writeManifestFile(tmpDir, { version: '0.7.2', providers: ['claude'], files: [] });

    await migrate(tmpDir, []);

    for (const f of planted) expect(fs.existsSync(f)).toBe(false);
    expect(readManifestFile(tmpDir).migrations).toContain('0001-prune-legacy-orphans');
    void providers;
  });

  it('records the ledger without dropping other manifest fields', async () => {
    seedProject(['.claude']);
    writeManifestFile(tmpDir, {
      version: '0.7.2',
      providers: ['claude'],
      files: ['a'],
      features: { 'tdd-pipeline': true },
      plugins: { gitnexus: true },
    });

    await migrate(tmpDir, []);

    const m = readManifestFile(tmpDir);
    expect(m.features).toEqual({ 'tdd-pipeline': true });
    expect(m.plugins).toEqual({ gitnexus: true });
    expect(m.files).toEqual(['a']);
  });

  it('refuses to run when no installation exists', async () => {
    await expect(migrate(tmpDir, [])).rejects.toThrow(/no add installation/i);
  });
});

// ---------------------------------------------------------------------------
// L3 — Behavioural acceptance
// ---------------------------------------------------------------------------

describe('behavioural acceptance (L3)', () => {
  it('L3.1 — cleans an orphan that is on disk but absent from manifest.files', async () => {
    seedProject(['.claude', '.opencode']);
    const planted = plantOrphan(['.claude', '.opencode']);
    // The install-path blind spot: on disk, invisible to any manifest diff.
    writeManifestFile(tmpDir, {
      version: '0.7.2',
      providers: ['claude', 'opencode'],
      files: ['.codeadd/scripts/status.sh'],
    });

    await migrate(tmpDir, []);

    for (const f of planted) expect(fs.existsSync(f)).toBe(false);
    expect(readManifestFile(tmpDir).migrations).toContain('0001-prune-legacy-orphans');
  });

  it('L3.2 — re-running reports nothing pending and touches no file', async () => {
    seedProject(['.claude']);
    writeManifestFile(tmpDir, { version: '0.7.2', providers: ['claude'], files: [] });
    await migrate(tmpDir, []);

    const keeper = path.join(tmpDir, '.claude', 'keep.md');
    fs.mkdirSync(path.dirname(keeper), { recursive: true });
    fs.writeFileSync(keeper, 'x');
    const snapshot = readManifestFile(tmpDir);

    await migrate(tmpDir, []);

    expect(fs.existsSync(keeper)).toBe(true);
    expect(readManifestFile(tmpDir).migrations).toEqual(snapshot.migrations);
  });
});

// ---------------------------------------------------------------------------
// 0006-retire-board (0075B) — the board feature is gone; the user's board data is not touched
// ---------------------------------------------------------------------------

describe('0006-retire-board (0075B)', () => {
  const BOARD_JSON = JSON.stringify({ remote: 'x', branch: 'board' });

  /** An install that had the board feature on, with its data around it. */
  function seedBoardInstall({ boardJson = true, features = { board: true, 'tdd-pipeline': true } } = {}) {
    writeManifestFile(tmpDir, { version: '1.0.0', providers: [], files: [], features });
    if (boardJson) fs.writeFileSync(path.join(tmpDir, '.codeadd', 'board.json'), BOARD_JSON, 'utf8');
  }

  it('the registry reads exactly 0001, 0002, 0003, 0006, 0007, 0008, 0009, 0010 — 0004 is gone and 0005 moved to docs migrate', () => {
    expect(MIGRATIONS.map((m) => m.id)).toEqual([
      '0001-prune-legacy-orphans',
      '0002-harvest-relations',
      '0003-retire-about-suffix',
      '0006-retire-board',
      '0007-move-qa-auth-seed',
      '0008-remove-qa-auth-seed',
      '0009-antigrav-native-root',
      '0010-design-frontend-design',
    ]);
    expect(allMigrationIds()).toEqual([...allMigrationIds()].sort());
    expect(MIGRATIONS.find((m) => m.id === '0006-retire-board').description).toMatch(/board/i);
  });

  it('a ledger that already holds 0004 gives no error and no pending entry for it', () => {
    const ledger = ['0004-sync-board-definitions', ...allMigrationIds()];
    expect(pendingMigrations(ledger).map((m) => m.id)).toEqual([]);
    const run = runMigrations({ cwd: tmpDir, providers: [] }, ledger);
    expect(run.failed).toEqual([]);
    expect(run.applied).toEqual([]);
    const partial = pendingMigrations(['0004-sync-board-definitions']);
    expect(partial.map((m) => m.id)).not.toContain('0004-sync-board-definitions');
    expect(partial.map((m) => m.id)).toContain('0006-retire-board');
  });

  it('with the flag on and board.json present: the flag goes, one note, board.json byte-identical', () => {
    seedBoardInstall();
    const out = retireBoard({ cwd: tmpDir });
    expect(readManifestFile(tmpDir).features).toEqual({ 'tdd-pipeline': true });
    expect(out.changes).toHaveLength(1);
    expect(out.notes).toHaveLength(1);
    expect(out.notes[0]).toMatch(/board was removed from the framework/);
    expect(out.notes[0]).toMatch(/untouched/);
    expect(out.notes[0]).toMatch(/board.{0,10}branch/);
    expect(out.notes[0]).toMatch(/\.codeadd\/board\.json/);
    expect(fs.readFileSync(path.join(tmpDir, '.codeadd', 'board.json'), 'utf8')).toBe(BOARD_JSON);
  });

  it('never touches the board branch or the board clone', () => {
    seedBoardInstall();
    const git = (...args) => spawnSync('git', args, { cwd: tmpDir, encoding: 'utf8' });
    git('init', '-q', '-b', 'main');
    git('-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'init');
    git('branch', 'board');
    const clone = path.join(tmpDir, 'board-clone');
    fs.mkdirSync(path.join(clone, 'data'), { recursive: true });
    fs.writeFileSync(path.join(clone, 'data', 'backlog.jsonl'), '{"id":"0001B"}\n');
    const prior = process.env.CODEADD_BOARD_DIR;
    process.env.CODEADD_BOARD_DIR = clone;
    try {
      retireBoard({ cwd: tmpDir });
    } finally {
      if (prior === undefined) delete process.env.CODEADD_BOARD_DIR;
      else process.env.CODEADD_BOARD_DIR = prior;
    }
    expect(git('branch', '--list', 'board').stdout).toContain('board');
    expect(fs.readFileSync(path.join(clone, 'data', 'backlog.jsonl'), 'utf8')).toBe('{"id":"0001B"}\n');
  });

  it('with no board.json the flag goes and notes is empty', () => {
    seedBoardInstall({ boardJson: false });
    const out = retireBoard({ cwd: tmpDir });
    expect(readManifestFile(tmpDir).features).toEqual({ 'tdd-pipeline': true });
    expect(out.notes).toEqual([]);
    expect(fs.existsSync(path.join(tmpDir, '.codeadd', 'board.json'))).toBe(false);
  });

  it('a second run changes nothing', () => {
    seedBoardInstall();
    retireBoard({ cwd: tmpDir });
    const manifestAfterFirst = fs.readFileSync(path.join(tmpDir, '.codeadd', 'manifest.json'), 'utf8');
    const again = retireBoard({ cwd: tmpDir });
    expect(again.changes).toEqual([]);
    expect(fs.readFileSync(path.join(tmpDir, '.codeadd', 'manifest.json'), 'utf8')).toBe(manifestAfterFirst);
    expect(fs.readFileSync(path.join(tmpDir, '.codeadd', 'board.json'), 'utf8')).toBe(BOARD_JSON);
  });

  it('a project with no manifest, or no board flag, is applied with no change', () => {
    expect(retireBoard({ cwd: tmpDir })).toEqual({ changes: [], notes: [] });
    seedBoardInstall({ boardJson: false, features: { 'tdd-pipeline': true } });
    expect(retireBoard({ cwd: tmpDir }).changes).toEqual([]);
  });

  it('through runMigrations 0006 is recorded as applied', () => {
    seedBoardInstall();
    const done = runMigrations({ cwd: tmpDir, providers: [] }, allMigrationIds().filter((id) => id !== '0006-retire-board'));
    expect(done.failed).toEqual([]);
    expect(done.applied).toEqual(['0006-retire-board']);
    expect(done.notes).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// 0007 is superseded; 0008 removes the retired QA key
// ---------------------------------------------------------------------------

describe('0007-move-qa-auth-seed is superseded and 0008-remove-qa-auth-seed removes the retired key', () => {
  const SEED = 'FIXTURE-PLACEHOLDER-not-a-real-credential';
  const ID7 = '0007-move-qa-auth-seed';
  const ID8 = '0008-remove-qa-auth-seed';
  const ledgerWithout = (...ids) => allMigrationIds().filter((id) => !ids.includes(id));
  const settingsPath = () => path.join(tmpDir, '.codeadd', 'settings.json');
  const localPath = () => path.join(tmpDir, '.codeadd', 'settings.local.json');
  const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

  function seedSettings(obj) {
    fs.mkdirSync(path.join(tmpDir, '.codeadd'), { recursive: true });
    fs.writeFileSync(settingsPath(), JSON.stringify(obj, null, 2) + '\n', 'utf8');
  }
  function seedLocal(obj) {
    fs.mkdirSync(path.join(tmpDir, '.codeadd'), { recursive: true });
    fs.writeFileSync(localPath(), JSON.stringify(obj, null, 2) + '\n', 'utf8');
  }
  const everythingPrinted = (result) =>
    JSON.stringify(result) + JSON.stringify(Object.values(log).flatMap((fn) => fn.mock?.calls ?? []));

  beforeEach(async () => {
    const { log: mocked } = await import('@clack/prompts');
    Object.assign(log, mocked);
    for (const fn of Object.values(mocked)) fn.mockClear?.();
  });

  it('0007 is a no-op on a settings file that holds the retired key, and its description is key-free', () => {
    seedSettings({ schema: 1, qa: { authSeed: SEED } });
    const before = fs.readFileSync(settingsPath(), 'utf8');
    const result = runMigrations({ cwd: tmpDir, providers: [] }, ledgerWithout(ID7, ID8), { registry: MIGRATIONS.filter((m) => m.id === ID7) });
    expect(result.applied).toEqual([ID7]);
    expect(result.changes).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(fs.readFileSync(settingsPath(), 'utf8')).toBe(before);
    expect(fs.existsSync(localPath())).toBe(false);
    const description = MIGRATIONS.find((m) => m.id === ID7).description;
    expect(description).not.toMatch(/authSeed|password/i);
    expect(description).toMatch(/0008/);
  });

  it('0008 sorts before every later id of allMigrationIds()', () => {
    expect(allMigrationIds().indexOf(ID8)).toBe(allMigrationIds().length - 3);
  });

  it('0008 removes the key from the tracked and the local file, keeps every other key, warns BREAKING and prints no value', () => {
    seedSettings({ schema: 1, other: { a: 1 }, qa: { baseUrl: 'http://localhost:3000', authSeed: SEED, extra: true } });
    seedLocal({ schema: 1, qa: { authSeed: SEED }, keep: true });
    const result = runMigrations({ cwd: tmpDir, providers: [] }, ledgerWithout(ID8));
    expect(result.failed).toEqual([]);
    expect(result.applied).toEqual([ID8]);
    const settings = readJson(settingsPath());
    expect(settings.qa).toEqual({ baseUrl: 'http://localhost:3000', extra: true });
    expect(Object.keys(settings)).toEqual(['schema', 'other', 'qa']);
    expect(readJson(localPath())).toEqual({ schema: 1, keep: true });
    const warnings = result.warnings.join('\n');
    expect(result.warnings.some((w) => w.startsWith('BREAKING:'))).toBe(true);
    expect(warnings).toContain('/add-qa-setup');
    expect(warnings).toMatch(/history/i);
    expect(warnings).not.toMatch(/password/i);
    expect(everythingPrinted(result)).not.toContain(SEED);
  });

  it('0008 drops a qa object that becomes empty', () => {
    seedSettings({ schema: 1, qa: { authSeed: SEED } });
    const result = runMigrations({ cwd: tmpDir, providers: [] }, ledgerWithout(ID8));
    expect(result.failed).toEqual([]);
    expect(readJson(settingsPath())).toEqual({ schema: 1 });
  });

  it('0008 on a key held only in the local file warns BREAKING without the history note', () => {
    seedSettings({ schema: 1, qa: { baseUrl: 'http://localhost:3000' } });
    seedLocal({ schema: 1, qa: { authSeed: SEED } });
    const result = runMigrations({ cwd: tmpDir, providers: [] }, ledgerWithout(ID8));
    expect(readJson(localPath())).toEqual({ schema: 1 });
    expect(readJson(settingsPath()).qa).toEqual({ baseUrl: 'http://localhost:3000' });
    expect(result.warnings.some((w) => w.startsWith('BREAKING:'))).toBe(true);
    expect(result.warnings.join('\n')).not.toMatch(/history/i);
    expect(everythingPrinted(result)).not.toContain(SEED);
  });

  it('0008 on a project without the key is a no-op that writes nothing', () => {
    seedSettings({ schema: 1, qa: { baseUrl: 'http://localhost:3000' } });
    const before = fs.readFileSync(settingsPath(), 'utf8');
    const result = runMigrations({ cwd: tmpDir, providers: [] }, ledgerWithout(ID8));
    expect(result.applied).toEqual([ID8]);
    expect(result.warnings).toEqual([]);
    expect(fs.readFileSync(settingsPath(), 'utf8')).toBe(before);
    expect(fs.existsSync(localPath())).toBe(false);
  });

  it('0008 with an unparsable local file throws and leaves both files byte-identical', () => {
    seedSettings({ schema: 1, qa: { authSeed: SEED } });
    fs.writeFileSync(localPath(), '{ "qa": { "authSeed": "' + SEED + '", ', 'utf8');
    const trackedBefore = fs.readFileSync(settingsPath(), 'utf8');
    const localBefore = fs.readFileSync(localPath(), 'utf8');
    const result = runMigrations({ cwd: tmpDir, providers: [] }, ledgerWithout(ID8));
    expect(result.failed.map((f) => f.id)).toEqual([ID8]);
    expect(result.applied).toEqual([]);
    expect(fs.readFileSync(settingsPath(), 'utf8')).toBe(trackedBefore);
    expect(fs.readFileSync(localPath(), 'utf8')).toBe(localBefore);
    expect(everythingPrinted(result)).not.toContain(SEED);
  });

  it('0008 with an unparsable tracked file throws and leaves the local file untouched', () => {
    fs.mkdirSync(path.join(tmpDir, '.codeadd'), { recursive: true });
    fs.writeFileSync(settingsPath(), '{ "qa": ', 'utf8');
    seedLocal({ schema: 1, qa: { authSeed: SEED } });
    const localBefore = fs.readFileSync(localPath(), 'utf8');
    const result = runMigrations({ cwd: tmpDir, providers: [] }, ledgerWithout(ID8));
    expect(result.failed.map((f) => f.id)).toEqual([ID8]);
    expect(fs.readFileSync(localPath(), 'utf8')).toBe(localBefore);
  });

  it('a project on 1.9.1 runs 0007 (no-op) then 0008, and no secret placement is left behind', () => {
    seedSettings({ schema: 1, qa: { baseUrl: 'http://localhost:3000', authSeed: SEED } });
    const result = runMigrations({ cwd: tmpDir, providers: [] }, ledgerWithout(ID7, ID8));
    expect(result.applied).toEqual([ID7, ID8]);
    expect(readJson(settingsPath()).qa).toEqual({ baseUrl: 'http://localhost:3000' });
    expect(fs.existsSync(localPath())).toBe(false);
    expect(everythingPrinted(result)).not.toContain(SEED);
  });

  it('dropRetiredQaKeys removes the key and reports whether it did', async () => {
    const { dropRetiredQaKeys } = await import('../src/migrations.js');
    const qa = { baseUrl: 'x', authSeed: SEED };
    expect(dropRetiredQaKeys(qa)).toEqual({ qa: { baseUrl: 'x' }, dropped: true });
    expect(dropRetiredQaKeys({ authSeed: SEED })).toEqual({ qa: undefined, dropped: true });
    expect(dropRetiredQaKeys({ baseUrl: 'x' })).toEqual({ qa: { baseUrl: 'x' }, dropped: false });
    expect(dropRetiredQaKeys(undefined)).toEqual({ qa: undefined, dropped: false });
  });

  it('the standalone migrate entry prints the BREAKING warning too, and not the value', async () => {
    writeManifestFile(tmpDir, { version: '1.0.0', providers: [], files: [], migrations: ledgerWithout(ID8) });
    seedSettings({ schema: 1, qa: { authSeed: SEED } });
    const { log: mocked } = await import('@clack/prompts');
    await migrate(tmpDir, []);
    const warned = mocked.warn.mock.calls.map((c) => String(c[0])).join('\n');
    expect(warned).toMatch(/BREAKING:/);
    const all = Object.values(mocked).flatMap((fn) => fn.mock.calls.flat()).join('\n');
    expect(all).not.toContain(SEED);
  });
});

// ---------------------------------------------------------------------------
// 0009 — Antigravity moves from the legacy .agent/ root to the native .agents/
// ---------------------------------------------------------------------------
describe('0009-antigrav-native-root (L2.6–L2.8)', () => {
  const ID = '0009-antigrav-native-root';
  const only = MIGRATIONS.filter((m) => m.id === ID);
  const ledgerWithout = () => allMigrationIds().filter((id) => id !== ID);
  const put = (rel, text = 'x') => {
    const full = path.join(tmpDir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, text);
  };
  const has = (rel) => fs.existsSync(path.join(tmpDir, rel));
  const run = (keys) =>
    runMigrations({ cwd: tmpDir, providers: keys.map((key) => ({ key, dest: '.agents' })) }, ledgerWithout(), { registry: only });
  const MCP = (extra = {}) => JSON.stringify({ mcpServers: { 'codeadd-docs': { command: 'npx', args: [] }, ...extra } });
  const nativeTree = () => put('.agents/agents/a.md');

  function seedLegacy({ userFile, mcp }) {
    writeManifestFile(tmpDir, {
      version: '1.0.0',
      providers: ['antigrav'],
      files: ['.agent/skills/add-plan/SKILL.md', '.agents/skills/add-plan/SKILL.md', '.agents/agents/a.md'],
    });
    put('.agent/skills/add-plan/SKILL.md');
    put('.agent/skills/add--gitnexus/SKILL.md');
    put('.agent/mcp_config.json', mcp);
    if (userFile) put('.agent/rules/mine.md', 'mine');
  }

  it('L2.6 removes managed files, plugin skills and the one MCP key; keeps the user file and .agent/', () => {
    seedLegacy({ userFile: true, mcp: MCP({ other: { command: 'x' } }) });
    nativeTree();
    put('.agents/skills/add-plan/SKILL.md');

    const result = run(['antigrav']);

    expect(result.failed).toEqual([]);
    expect(result.applied).toEqual([ID]);
    expect(has('.agent/skills/add-plan/SKILL.md')).toBe(false);
    expect(has('.agent/skills/add--gitnexus')).toBe(false);
    expect(JSON.parse(fs.readFileSync(path.join(tmpDir, '.agent/mcp_config.json'), 'utf8'))).toEqual({
      mcpServers: { other: { command: 'x' } },
    });
    expect(has('.agent/rules/mine.md')).toBe(true);
    expect(has('.agent')).toBe(true);
    // Never outside .agent/
    expect(has('.agents/skills/add-plan/SKILL.md')).toBe(true);
    expect(has('.agents/agents/a.md')).toBe(true);
    for (const line of result.changes) expect(line).toMatch(/^(removed|deleted|updated)\b/);
  });

  it('L2.6 with no user file and an MCP file holding only the docs server, .agent/ is gone', () => {
    seedLegacy({ userFile: false, mcp: MCP() });
    nativeTree();

    const result = run(['antigrav']);

    expect(result.failed).toEqual([]);
    expect(has('.agent')).toBe(false);
    expect(has('.agents/agents/a.md')).toBe(true);
  });

  it('L2.6 preserves a manifest-listed path that shouldPreserve protects', () => {
    seedLegacy({ userFile: false, mcp: MCP() });
    nativeTree();
    put('.agent/skills/add-plan/history/session.json', 'keep');
    writeManifestFile(tmpDir, {
      version: '1.0.0',
      providers: ['antigrav'],
      files: ['.agent/skills/add-plan/SKILL.md', '.agent/skills/add-plan/history/session.json'],
    });

    run(['antigrav']);

    expect(has('.agent/skills/add-plan/history/session.json')).toBe(true);
  });

  it('L2.7 throws while the native tree is missing, deletes nothing and is reported failed, not applied', () => {
    seedLegacy({ userFile: false, mcp: MCP() });

    const result = run(['antigrav']);

    expect(result.applied).toEqual([]);
    expect(result.failed.map((f) => f.id)).toEqual([ID]);
    expect(has('.agent/skills/add-plan/SKILL.md')).toBe(true);
    expect(has('.agent/skills/add--gitnexus/SKILL.md')).toBe(true);
    expect(has('.agent/mcp_config.json')).toBe(true);
  });

  it('L2.8 without antigrav it touches nothing and is recorded as applied', () => {
    seedLegacy({ userFile: false, mcp: MCP() });

    const result = run(['claude', 'codex']);

    expect(result.failed).toEqual([]);
    expect(result.applied).toEqual([ID]);
    expect(result.changes).toEqual([]);
    expect(has('.agent/skills/add-plan/SKILL.md')).toBe(true);
    expect(has('.agent/mcp_config.json')).toBe(true);
  });

  it('review: a hostile or malformed manifest cannot make it delete outside .agent/ or fail forever', () => {
    nativeTree();
    put('.agents/skills/keep/SKILL.md', 'keep');
    put('.agent/skills/add-plan/SKILL.md');
    put('.agent/some-dir/inner.md', 'inner');
    writeManifestFile(tmpDir, {
      version: '1.0.0',
      providers: ['antigrav'],
      files: [
        42,
        null,
        '.agent/../.agents/skills/keep/SKILL.md',
        '.agent/some-dir',
        '.agent/skills/add-plan/SKILL.md',
      ],
    });

    const result = run(['antigrav']);

    expect(result.failed).toEqual([]);
    expect(has('.agents/skills/keep/SKILL.md')).toBe(true);
    expect(has('.agent/some-dir/inner.md')).toBe(true);
    expect(has('.agent/skills/add-plan/SKILL.md')).toBe(false);
  });

  it('review: a manifest whose files is not an array is ignored, not a failure', () => {
    nativeTree();
    writeManifestFile(tmpDir, { version: '1.0.0', providers: ['antigrav'], files: 'nope' });
    expect(run(['antigrav']).failed).toEqual([]);
  });

  it('review: a symlinked .agent/skills is never followed — nothing outside .agent/ is deleted', () => {
    nativeTree();
    put('shared/add--gitnexus/SKILL.md', 'shared');
    put('shared/add-plan/SKILL.md', 'shared');
    fs.mkdirSync(path.join(tmpDir, '.agent'), { recursive: true });
    fs.symlinkSync(path.join(tmpDir, 'shared'), path.join(tmpDir, '.agent/skills'));
    writeManifestFile(tmpDir, { version: '1.0.0', providers: ['antigrav'], files: ['.agent/skills/add-plan/SKILL.md'] });

    const result = run(['antigrav']);

    expect(result.failed).toEqual([]);
    expect(has('shared/add--gitnexus/SKILL.md')).toBe(true);
    expect(has('shared/add-plan/SKILL.md')).toBe(true);
  });
});

describe('0010-design-frontend-design', () => {
  const ID = '0010-design-frontend-design';
  const SKILL = '.claude/skills/ui-ux-pro-max/SKILL.md';

  /** A project with the design plugin on, ui-ux-pro-max installed, and a catalog whose probe answers `found`. */
  function seedDesign({ found, plugins = { design: { enabled: true } }, ...rest }) {
    const catalog = path.join(tmpDir, 'catalog.json');
    fs.writeFileSync(catalog, JSON.stringify({ design: { type: 'skill', detect: `node -e "process.exit(${found ? 0 : 1})"` } }));
    process.env.CODEADD_PLUGINS_CATALOG = catalog;
    writeManifestFile(tmpDir, { version: '1.14.0', providers: ['claude', 'cursor'], files: [], plugins, ...rest });
    fs.mkdirSync(path.dirname(path.join(tmpDir, SKILL)), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, SKILL), '# skill\n');
  }
  const run = (providers = [{ key: 'claude' }, { key: 'cursor' }]) => moveDesignToFrontendDesign({ cwd: tmpDir, providers });

  afterEach(() => {
    delete process.env.CODEADD_PLUGINS_CATALOG;
  });

  it('with the skill missing: warns with the install and apply commands, and changes nothing on disk', () => {
    seedDesign({ found: false });
    const before = fs.readFileSync(path.join(tmpDir, '.codeadd', 'manifest.json'), 'utf8');
    const { changes, notes, warnings } = run();
    expect([changes, notes]).toEqual([[], []]);
    expect(warnings).toHaveLength(1);
    for (const s of [
      'npx skills add anthropics/skills --skill frontend-design --agent claude-code cursor\n',
      'codeadd plugins enable design\n',
      '/add-setup',
      'no effect until',
    ]) {
      expect(warnings[0], s).toContain(s);
    }
    expect(fs.readFileSync(path.join(tmpDir, '.codeadd', 'manifest.json'), 'utf8')).toBe(before);
    expect(fs.existsSync(path.join(tmpDir, SKILL))).toBe(true);
  });

  it('names antigravity as the skills installer does, and carries --global for a global install', () => {
    seedDesign({ found: false, scope: 'global' });
    const [warning] = run([{ key: 'antigrav' }]).warnings;
    expect(warning).toContain('--agent antigravity --global\n');
    expect(warning).toContain('codeadd plugins enable design --global\n');
  });

  it('with the skill installed: one note, no warning', () => {
    seedDesign({ found: true });
    const { changes, notes, warnings } = run();
    expect([changes, warnings]).toEqual([[], []]);
    expect(notes).toEqual([expect.stringContaining('now uses the frontend-design skill')]);
  });

  it('is silent when the plugin is off, was never on, or there is no manifest', () => {
    const quiet = { changes: [], notes: [], warnings: [] };
    expect(run()).toEqual(quiet);
    for (const plugins of [{ design: { enabled: false } }, {}]) {
      seedDesign({ found: false, plugins });
      expect(run()).toEqual(quiet);
    }
  });

  it('is recorded as applied, and codeadd migrate prints the warning', async () => {
    seedDesign({ found: false, migrations: allMigrationIds().filter((id) => id !== ID) });
    const { log: clack } = await import('@clack/prompts');
    await migrate(tmpDir);
    expect(clack.warn).toHaveBeenCalledWith(expect.stringContaining('--skill frontend-design'));
    expect(readManifestFile(tmpDir).migrations).toContain(ID);
    expect(readManifestFile(tmpDir).plugins).toEqual({ design: { enabled: true } });
  });
});
