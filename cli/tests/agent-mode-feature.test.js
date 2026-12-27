/**
 * agent-mode feature -- plan 2026-10-09T184411-PLAN--agent-mode-feature (0038B).
 *
 * L1 levels of the plan's Validation Matrix. Each describe block is the level
 * that goes green in the F-block named in its title; the file grows with the
 * build, one RED-first assertion per F-block.
 */
import { describe, it, expect, vi, beforeEach, afterEach, afterAll } from 'vitest';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

import { PROVIDERS, supportsCommandInjection, commandRelPath } from '../src/providers.js';
import { FEATURES, enableFeature, disableFeature } from '../src/features.js';
import { treeFixture } from './helpers/tree-fixture.js';
import { agentModePoints as agentModePointsForTest } from './helpers/agent-mode-points.js';
import { composeSlot, resolvePlaceholders, parseFragmentSections } from '../src/injection-core.js';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const require = createRequire(import.meta.url);
const { resolveResourcePaths } = require(path.join(ROOT, 'scripts', 'build.js'));
const PROVIDER_MAP = JSON.parse(fs.readFileSync(path.join(ROOT, 'framwork', 'provider-map.json'), 'utf8')).providers;
const CMD_PROVIDERS = Object.entries(PROVIDERS).filter(([, p]) => supportsCommandInjection(p)).map(([k]) => k);

describe('L1.1 (F1) -- a fallback resolves its placeholders per provider', () => {
  const TEXT = 'load {{skill:add--human-interaction/SKILL.md}}, then {{cmd:add-plan}} ({{addpath:scripts/x.cjs}})';
  const slot = (fallback) => ({
    id: 'agent-mode.interaction',
    resource: { name: 'add-plan', kind: 'command' },
    fallback,
    members: [{ namespace: 'feature', name: 'agent-mode', section: 'interaction' }],
  });

  it.each(CMD_PROVIDERS)('%s: the fallback equals what the build resolves for the same text', (key) => {
    const composed = composeSlot(slot(TEXT), [{ contribute: false }], PROVIDERS[key]);
    expect(composed.usedFallback).toBe(true);
    expect(composed.text).toBe(resolveResourcePaths(TEXT, PROVIDER_MAP[key]));
    expect(composed.text).toBe(resolvePlaceholders(TEXT, PROVIDERS[key]));
    expect(composed.text).not.toMatch(/\{\{(skill|cmd|addpath):/);
  });

  it('a contributing member still wins over the fallback', () => {
    const composed = composeSlot(slot(TEXT), [{ contribute: true, text: 'member\n' }], PROVIDERS.claude);
    expect(composed.usedFallback).toBe(false);
    expect(composed.text).toBe('member\n');
  });

  it('an empty fallback stays zero bytes', () => {
    expect(composeSlot(slot(''), [{ contribute: false }], PROVIDERS.claude).text).toBe('');
  });

  it('with no provider the fallback is returned as authored (the old call shape)', () => {
    expect(composeSlot(slot(TEXT), [{ contribute: false }]).text).toBe(TEXT);
  });
});

describe('L1.8 (F2) -- a fallback holding a raw .codeadd/ path warns at build', () => {
  const build = require(path.join(ROOT, 'scripts', 'build.js'));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fallback-lint-'));
  afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));
  beforeEach(() => build._resetLintCache());

  it('warns for a raw .codeadd/skills/ reference and returns the bytes unchanged', () => {
    const file = path.join(tmp, 'agent-mode.raw.md');
    fs.writeFileSync(file, 'read .codeadd/skills/add--human-interaction/SKILL.md first\n');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      expect(build.readFallbackFile(file)).toBe('read .codeadd/skills/add--human-interaction/SKILL.md first');
      expect(warn.mock.calls.map((c) => c.join(' ')).join('\n')).toMatch(/LINT .*raw \.codeadd\/skills\/ reference/);
    } finally {
      warn.mockRestore();
    }
  });

  it('is silent for a fallback that uses a placeholder', () => {
    const file = path.join(tmp, 'agent-mode.clean.md');
    fs.writeFileSync(file, 'read {{skill:add--human-interaction/SKILL.md}} first\n');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      build.readFallbackFile(file);
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });
});

// ---------------------------------------------------------------------------
// L1.4 -- the human-only sections move, byte for byte, into add--human-interaction
// ---------------------------------------------------------------------------
const SKILLS = path.join(ROOT, 'framwork', '.codeadd', 'skills');
const MOVED_DIR = path.join(import.meta.dirname, 'fixtures', 'agent-mode-moved');
const readNorm = (file) => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
const fixture = (name) => readNorm(path.join(MOVED_DIR, `${name}.md`)).replace(/\n$/, '');

// Each fixture is the text at the base commit (a14dd45), taken by line range.
// Where the passage lives afterwards: `from` is the skill it leaves (F5-F7).
const MOVED = [
  { name: 'dm-confirm-row', from: 'add--delivery-mode' },
  { name: 'dm-no-invocation', from: 'add--delivery-mode' },
  { name: 'dm-offer-gate', from: 'add--delivery-mode' },
  { name: 'dm-real-activity', from: 'add--delivery-mode' },
  { name: 'dm-deciding-not-replaced', from: 'add--delivery-mode' },
  { name: 'dm-semi-automatic', from: 'add--delivery-mode' },
  { name: 'dm-rule-offer-once', from: 'add--delivery-mode' },
  { name: 'dm-rule-no-invocation', from: 'add--delivery-mode' },
  { name: 'dm-rule-no-real-activity', from: 'add--delivery-mode' },
  { name: 'dm-rule-no-substitute', from: 'add--delivery-mode' },
  { name: 'fr-second-response-body', from: 'add--final-report' },
  { name: 'fs-structured-tool', from: 'add--feature-specification' },
];

describe('L1.4(a) (F4) -- add--human-interaction holds every moved section byte for byte', () => {
  const human = () => readNorm(path.join(SKILLS, 'add--human-interaction', 'SKILL.md'));

  it('exists with a name and description in its frontmatter', () => {
    const text = human();
    expect(text).toMatch(/^---\nname: add--human-interaction\ndescription: ".+"\n---\n/);
  });

  it.each(MOVED.map((m) => m.name))('holds %s verbatim', (name) => {
    expect(human()).toContain(fixture(name));
  });

  it('owns both continuation contract ids', () => {
    const text = human();
    expect(text).toContain('chat-continuation-eligibility-v1');
    expect(text).toContain('chat-continuation-output-v1');
  });

  it('is registered in the product provider map', () => {
    const map = JSON.parse(fs.readFileSync(path.join(ROOT, 'framwork', 'provider-map.json'), 'utf8'));
    expect(map.skills).toHaveProperty('add--human-interaction');
  });
});

// ---------------------------------------------------------------------------
// L1.5 -- the bot text describes behaviour, never the result contract
// ---------------------------------------------------------------------------
// Words a result contract owns. The schema's own description carries them; no
// prompt may (.codeadd/docs/deliveries/2026-10-08T193103-PLAN--product-agent-mode-claude-code).
// `stopped` is a status value only when written as one: the plain word appears in the human text the fallbacks keep verbatim.
const CONTRACT_WORDS = [/needs-approval/i, /`stopped`/, /status\W+(?:is\W+)?stopped/i, /next_step/, /structured_output/, /json-schema/i, /result block/i];

function agentModeTexts() {
  const files = [path.join(SKILLS, 'add--agent-interaction', 'SKILL.md')];
  for (const dir of [path.join(ROOT, 'framwork', '.codeadd', 'fragments', 'agent-mode')]) {
    if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir)) files.push(path.join(dir, f));
  }
  const fallbacks = path.join(ROOT, 'framwork', '.codeadd', 'fallbacks');
  for (const f of fs.readdirSync(fallbacks)) if (f.startsWith('agent-mode.')) files.push(path.join(fallbacks, f));
  return files.filter((f) => fs.existsSync(f)).map((f) => ({ file: path.relative(ROOT, f), text: readNorm(f) }));
}

describe('L1.5 (F8) -- add--agent-interaction exists and speaks behaviour only', () => {
  const agent = () => readNorm(path.join(SKILLS, 'add--agent-interaction', 'SKILL.md'));

  it('exists with frontmatter, registered in the product provider map', () => {
    expect(agent()).toMatch(/^---\nname: add--agent-interaction\ndescription: ".+"\n---\n/);
    const map = JSON.parse(fs.readFileSync(path.join(ROOT, 'framwork', 'provider-map.json'), 'utf8'));
    expect(map.skills).toHaveProperty('add--agent-interaction');
  });

  it('has one section per kind of pause', () => {
    const text = agent();
    for (const h of ['## Questions', '## Approval and deciding stops', '## Confirming stops', '## Error stops', '## Closing']) {
      expect(text, h).toContain(h);
    }
  });

  it('states the question format and the accepted answers', () => {
    const text = agent();
    expect(text).toContain('### 1.');
    expect(text).toContain('RECOMMENDED');
    expect(text).toContain('`1a, 2b`');
    expect(text).toContain('`recommended`');
    expect(text).toMatch(/never call a structured-question tool/i);
  });

  it('closes with the next command and offers no continuation', () => {
    const text = agent();
    expect(text).toMatch(/next command[^\n]*last line|last line[^\n]*next command/i);
    expect(text).toMatch(/no continuation offer/i);
  });

  it('publishes codeadd-docs at the close, so a fresh clone finds what the run wrote', () => {
    const text = agent();
    const closing = text.slice(text.indexOf('## Closing'), text.indexOf('## Rules'));
    expect(closing).toContain('node .codeadd/scripts/docs-branch.cjs push');
    expect(closing).toContain('DOCS_COMMIT=committed');
    expect(closing).toMatch(/not a\s+stop/);
    expect(closing).toMatch(/code branch keeps its own publish stop/);
  });

  it('the human skill names it as the bot counterpart', () => {
    expect(readNorm(path.join(SKILLS, 'add--human-interaction', 'SKILL.md'))).toContain('`add--agent-interaction`');
  });

  it('an error stop offers no alternative, and a failed prerequisite gate is one even when labelled deciding (0039B)', () => {
    const text = agent();
    const section = text.slice(text.indexOf('## Error stops'), text.indexOf('## Closing'));
    expect(section).toMatch(/DO NOT: Offer an (?:alternative|exception)/);
    expect(section).toMatch(/prerequisite/i);
    expect(section).toMatch(/deciding/i);
    const approval = text.slice(text.indexOf('## Approval and deciding stops'), text.indexOf('## Confirming stops'));
    expect(approval).toMatch(/error stop outranks/i);
    // the deciding-stop rule for real choices stays as it was
    expect(text).toContain('A **deciding** stop presents a choice nobody has made yet');
  });

  it('the agent-mode add-plan stop-kinds text no longer calls a failed prerequisite gate a deciding choice (0039B)', () => {
    const body = memberBody('add-plan', 'stop-kinds');
    expect(body).not.toMatch(/Every gate above\s+that stops is deciding/);
    expect(body).toMatch(/error stop/i);
    expect(body).toMatch(/prerequisite/i);
  });

  it('no agent-mode text names a result field, a status or the schema flag', () => {
    const texts = agentModeTexts();
    expect(texts.length).toBeGreaterThan(0);
    for (const { file, text } of texts) {
      for (const re of CONTRACT_WORDS) expect(text, `${file} matches ${re}`).not.toMatch(re);
    }
  });
});

// ---------------------------------------------------------------------------
// Phase C -- one F-block per command. AGENT_SLOTS grows by one entry per F-block
// (the plan's end-state map); every test below is parameterised over it.
// ---------------------------------------------------------------------------
const CODEADD = path.join(ROOT, 'framwork', '.codeadd');
const AGENT_SLOTS = {
  'add-brainstorm': ['interaction', 'output-cap', 'cap-scope', 'objective-draft', 'cadence', 'structured-ask', 'approval-ask', 'offer', 'rules-cadence'],
  'add-new': ['interaction', 'output-cap', 'confirm-wait', 'closing-route', 'offer'],
  'add-plan': ['interaction', 'stop-kinds', 'preview-wait', 'closing-route', 'offer'],
  'add-build': ['interaction', 'checkpoint-route', 'offer'],
  'add-review': ['interaction', 'staging-consent', 'offer'],
  'add-done': ['interaction', 'ci-watch', 'offer'],
  'add-diagnose': ['interaction', 'offer'],
  'add-hotfix': ['interaction', 'offer'],
  'add-qa-setup': ['interaction', 'install-confirm', 'config-values', 'offer'],
  'add-pull-request': ['interaction', 'offer'],
  'add-audit': ['interaction', 'offer'],
  'add-wiki': ['interaction', 'offer'],
};
const SIDECAR = () => JSON.parse(fs.readFileSync(path.join(CODEADD, 'injection-points.json'), 'utf8'));
const agentSlotsOf = (command) =>
  SIDECAR().slots.filter((s) => (s.resource.owner || s.resource.name) === command && s.id.startsWith('agent-mode.'));
const slotTargetFile = (cwd, key, slot) => {
  const p = PROVIDERS[key];
  if (slot.resource.kind === 'reference') {
    return p.skillsSubdir ? path.join(cwd, p.dest, p.skillsSubdir, ...slot.resource.name.split('/')) : null;
  }
  const rel = commandRelPath(p, slot.resource.name);
  return rel ? path.join(cwd, p.dest, rel) : null;
};

function memberBody(command, section) {
  const raw = readNorm(path.join(CODEADD, 'fragments', 'agent-mode', `${command}.md`));
  return parseFragmentSections(raw).get(section);
}

describe('L1.2 (F3/F10-F21) -- agent-mode is registered, off by default, and lists only commands that carry slots', () => {
  it('has an entry that is disabled by default', () => {
    const meta = FEATURES['agent-mode'];
    expect(meta).toBeTruthy();
    expect(meta.default).toBe(false);
    expect(typeof meta.description).toBe('string');
  });

  it('lists the twelve commands of the plan (F21 closes the set)', () => {
    expect([...FEATURES['agent-mode'].commands].sort()).toEqual([
      'add-audit', 'add-brainstorm', 'add-build', 'add-diagnose', 'add-done', 'add-hotfix',
      'add-new', 'add-plan', 'add-pull-request', 'add-qa-setup', 'add-review', 'add-wiki',
    ]);
  });

  it('lists exactly the commands whose F-block has landed', () => {
    expect([...FEATURES['agent-mode'].commands].sort()).toEqual(Object.keys(AGENT_SLOTS).sort());
  });
});

describe.each(Object.keys(AGENT_SLOTS))('L1.3 -- %s carries its agent-mode slots', (command) => {
  it('the sidecar holds exactly the planned slots, one agent-mode member each, with a safe fallback path', () => {
    const slots = agentSlotsOf(command);
    expect(slots.map((s) => s.id.slice('agent-mode.'.length)).sort()).toEqual([...AGENT_SLOTS[command]].sort());
    for (const s of slots) {
      const section = s.id.slice('agent-mode.'.length);
      expect(s.members, s.id).toEqual([{ namespace: 'feature', name: 'agent-mode', section }]);
      expect(s.fallbackPath, s.id).toMatch(/^fallbacks\/agent-mode\.[A-Za-z0-9._-]+\.md$/);
      expect(s.fallback.length, s.id).toBeGreaterThan(0);
    }
  });

  it('the fragment holds one non-empty section per slot and nothing else', () => {
    const raw = readNorm(path.join(CODEADD, 'fragments', 'agent-mode', `${command}.md`));
    const sections = parseFragmentSections(raw);
    expect([...sections.keys()].sort()).toEqual([...AGENT_SLOTS[command]].sort());
    for (const [name, body] of sections) expect(body.trim().length, name).toBeGreaterThan(0);
  });
});

describe('L1.6 / L1.7 -- the installed render, feature on and off', () => {
  const fixtureAM = treeFixture({
    prefix: 'agent-mode-',
    copy: [
      ...Object.values(PROVIDERS).map((meta) => ({ src: meta.src, dest: meta.dest, optional: true })),
      ...Object.values(PROVIDERS).filter((meta) => meta.agentsSrc).map((meta) => ({ src: meta.agentsSrc, dest: meta.agentsDest ?? meta.dest, optional: true })),
      { src: 'framwork/.codeadd', dest: '.codeadd' },
    ],
    manifest: {
      at: '.codeadd/manifest.json',
      data: { version: '0.0.0', providers: Object.keys(PROVIDERS), features: {}, plugins: {}, hashes: {} },
    },
    normalize: true,
  });
  let tmp;
  beforeEach(() => { tmp = fixtureAM.root(); });
  afterEach(() => fixtureAM.cleanup());
  afterAll(() => fixtureAM.dispose());

  const installed = (key, command) => {
    const file = path.join(tmp, PROVIDERS[key].dest, commandRelPath(PROVIDERS[key], command));
    return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  };
  const cases = Object.keys(AGENT_SLOTS).flatMap((command) => CMD_PROVIDERS.map((key) => [command, key]));

  it.each(cases)('%s on %s: with agent-mode OFF every fallback renders and no member text does', (command, key) => {
    const text = installed(key, command);
    if (text === null) return;
    expect(agentSlotsOf(command)).toHaveLength(AGENT_SLOTS[command].length);
    if (key === 'antigrav') {
      expect(text, `YAML frontmatter on ${command} OFF`).toMatch(new RegExp(`^---\\nname: ${command}\\ndescription: .+\\n---\\n`));
    }
    for (const s of agentSlotsOf(command)) {
      const target = slotTargetFile(tmp, key, s);
      const targetText = target && fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : null;
      expect(targetText, `${s.id} target missing on ${key}`).not.toBeNull();
      const section = s.id.slice('agent-mode.'.length);
      expect(targetText, `${s.id} fallback`).toContain(resolvePlaceholders(s.fallback, PROVIDERS[key]).trim());
      expect(targetText, `${s.id} member`).not.toContain(resolvePlaceholders(memberBody(command, section), PROVIDERS[key]).trim());
    }
  });

  it.each(cases)('%s on %s: with agent-mode ON every member renders and no fallback text does', (command, key) => {
    enableFeature(tmp, 'agent-mode');
    const text = installed(key, command);
    if (text === null) return;
    expect(agentSlotsOf(command)).toHaveLength(AGENT_SLOTS[command].length);
    if (key === 'antigrav') {
      expect(text, `YAML frontmatter on ${command} ON`).toMatch(new RegExp(`^---\\nname: ${command}\\ndescription: .+\\n---\\n`));
    }
    for (const s of agentSlotsOf(command)) {
      const target = slotTargetFile(tmp, key, s);
      const targetText = target && fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : null;
      expect(targetText, `${s.id} target missing on ${key}`).not.toBeNull();
      const section = s.id.slice('agent-mode.'.length);
      expect(targetText, `${s.id} member`).toContain(resolvePlaceholders(memberBody(command, section), PROVIDERS[key]).trim());
      expect(targetText, `${s.id} fallback`).not.toContain(resolvePlaceholders(s.fallback, PROVIDERS[key]).trim());
    }
  });
});

describe('L1.4(b) (F5-F7) -- the moved sections are gone from their old owners', () => {
  const BY_OWNER = {
    'add--delivery-mode': MOVED.filter((m) => m.from === 'add--delivery-mode').map((m) => m.name),
    'add--final-report': MOVED.filter((m) => m.from === 'add--final-report').map((m) => m.name),
    'add--feature-specification': MOVED.filter((m) => m.from === 'add--feature-specification').map((m) => m.name),
  };

  it.each(Object.entries(BY_OWNER).flatMap(([owner, names]) => names.map((n) => [owner, n])))(
    '%s no longer holds %s',
    (owner, name) => {
      expect(readNorm(path.join(SKILLS, owner, 'SKILL.md'))).not.toContain(fixture(name));
    },
  );

  it('add--delivery-mode points at the interaction skill instead, and names no offer rule', () => {
    const text = readNorm(path.join(SKILLS, 'add--delivery-mode', 'SKILL.md'));
    expect(text).toContain('the interaction skill the command loaded');
    expect(text).toContain('`{{skill:add--human-interaction/SKILL.md}}`');
    expect(text).not.toContain('ask ONCE whether');
  });
});

describe('L1.4(c) (F23) -- nothing names the old owners for the continuation contracts', () => {
  const walkMd = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return walkMd(p);
    return e.name.endsWith('.md') ? [p] : [];
  });

  it('no product artefact or fallback ties a chat-continuation id to add--delivery-mode or add--final-report', () => {
    // Within one paragraph and one table cell: a table row that merely says "as add--delivery-mode
    // describes" is not an owner claim.
    const id = /chat-continuation-(?:eligibility|output)-v1/.source;
    const old = /(?:add--delivery-mode|add--final-report)/.source;
    const gap = /(?:(?!\n\n|\|)[\s\S]){0,260}?/.source;
    const owner = new RegExp(`${id}${gap}${old}|${old}${gap}${id}`);
    const bad = walkMd(CODEADD)
      .filter((f) => !f.includes(`${path.sep}add--human-interaction${path.sep}`))
      .filter((f) => owner.test(readNorm(f)))
      .map((f) => path.relative(ROOT, f));
    expect(bad).toEqual([]);
  });
});

const GUIDE = () => readNorm(path.join(ROOT, 'agent-mode', 'README.md'));

describe('F22 -- the bot guide says how to turn the mode on and how to answer', () => {
  const guide = GUIDE;

  it('tells how to enable the feature on install and on modify', () => {
    const text = guide();
    expect(text).toContain('--enable-feature agent-mode');
    expect(text).toMatch(/npx codeadd install[^\n]*--enable-feature agent-mode/);
    expect(text).toMatch(/npx codeadd modify[^\n]*--enable-feature agent-mode/);
  });

  it('documents the answer format: 1a, 2b, recommended, and free text per number', () => {
    const text = guide();
    expect(text).toContain('`1a, 2b`');
    expect(text).toContain('`recommended`');
    expect(text).toMatch(/free text/i);
  });

  it('no longer claims /add-done stops before the merge, and says it merges after its gates', () => {
    const text = guide();
    expect(text).not.toMatch(/always stops before the merge/);
    expect(text).toMatch(/\/add-done[^\n]*merges automatically/);
    expect(text).toMatch(/pending/i);
  });

  it('says an automatic delivery can run several stages in one call and that stage names the last', () => {
    const text = guide();
    expect(text).toMatch(/automatic/);
    expect(text).toMatch(/several stages/);
    expect(text).toMatch(/publish stop/);
    expect(text).toMatch(/`stage`/);
  });
});

// ---------------------------------------------------------------------------
// Phase E -- the internal pipeline asks in one numbered batch, always (no feature)
// ---------------------------------------------------------------------------
const WORKBENCH = path.join(ROOT, 'workbench');
const wb = (...parts) => readNorm(path.join(WORKBENCH, ...parts));

describe('F25 -- add-interaction is the one internal rule for a stop that asks', () => {
  it('exists, registered in the workbench provider map only', () => {
    expect(wb('skills', 'add-interaction', 'SKILL.md')).toMatch(/^---\nname: add-interaction\ndescription: ".+"\n---\n/);
    const own = JSON.parse(fs.readFileSync(path.join(WORKBENCH, 'provider-map.json'), 'utf8'));
    expect(own.skills).toHaveProperty('add-interaction');
    const product = JSON.parse(fs.readFileSync(path.join(ROOT, 'framwork', 'provider-map.json'), 'utf8'));
    expect(product.skills).not.toHaveProperty('add-interaction');
  });

  it('states the batch: all questions at once, numbered, each with a recommendation and why', () => {
    const text = wb('skills', 'add-interaction', 'SKILL.md');
    expect(text).toMatch(/all (?:its )?questions? at once|every question[^\n]*one message/i);
    expect(text).toContain('### 1.');
    expect(text).toContain('RECOMMENDED');
    expect(text).toContain('`1a, 2b`');
    expect(text).toContain('`recommended`');
    expect(text).toMatch(/free text/i);
    expect(text).toMatch(/only what is left|only the questions (?:that )?(?:are )?left/i);
  });

  it('names the one exception: brainstorm 8.1 gives no recommendation, and says why', () => {
    const text = wb('skills', 'add-interaction', 'SKILL.md');
    expect(text).toMatch(/8\.1/);
    expect(text).toMatch(/no recommendation|does not pick|does not recommend/i);
  });

  it('keeps the single free-text question a single question', () => {
    expect(wb('skills', 'add-interaction', 'SKILL.md')).toMatch(/What do you want to explore/);
  });

  it('calls no structured-question tool and no separate option table', () => {
    const text = wb('skills', 'add-interaction', 'SKILL.md');
    expect(text).toMatch(/no structured-question tool|never call a structured-question tool/i);
  });
});

describe('F26 -- the internal brainstorm asks in batches', () => {
  const text = () => wb('skills', 'add-framework--brainstorm', 'SKILL.md');

  it('points at add-interaction and declares it', () => {
    expect(text()).toContain('`add-interaction`');
    expect(text()).toMatch(/<!-- uses:[\s\S]*?- skill: add-interaction[\s\S]*?-->/);
  });

  it('no longer asks one at a time or through a structured-question tool', () => {
    const t = text();
    expect(t).not.toMatch(/Ask questions one per message/);
    expect(t).not.toMatch(/Ask ONE clarifying question/);
    expect(t).not.toMatch(/Ask one question at a time/);
    expect(t).not.toMatch(/Ask through the provider.s structured-question tool/);
    expect(t).not.toMatch(/Present it through the provider's\s+structured-question tool/);
    expect(t).not.toMatch(/The workbench no longer ships to one provider/);
  });

  it('8.1 stays without a recommendation and says so', () => {
    const t = text();
    const at = t.indexOf('\n### 8.1 ');
    expect(at).toBeGreaterThan(-1);
    const slice = t.slice(at, at + 5000);
    expect(slice).toMatch(/no RECOMMENDED line, on purpose/);
  });
});

describe('F27 -- the internal plan asks its questionnaire as one recommended batch', () => {
  const text = () => wb('skills', 'add-framework--plan', 'SKILL.md');

  it('routes STEP 4 through add-interaction and declares it', () => {
    expect(text()).toContain('`add-interaction`');
    expect(text()).toMatch(/<!-- uses:[\s\S]*?- skill: add-interaction[\s\S]*?-->/);
  });

  it('makes the recommendation mandatory, not conditional on a clearly better option', () => {
    const t = text();
    expect(t).not.toMatch(/Mark the probable option when one is clearly better/);
    expect(t).toMatch(/Every question carries a RECOMMENDED option/);
  });
});

describe('F28 -- the internal build asks its approval, finding and push as numbered items', () => {
  const text = () => wb('skills', 'add-framework--build', 'SKILL.md');

  it('routes through add-interaction and declares it', () => {
    expect(text()).toContain('`add-interaction`');
    expect(text()).toMatch(/<!-- uses:[\s\S]*?- skill: add-interaction[\s\S]*?-->/);
  });

  it('collects the decision findings into one batch instead of presenting each alone', () => {
    const t = text();
    expect(t).not.toMatch(/Present that finding alone and WAIT/);
    expect(t).toMatch(/Present every such finding together, in one numbered batch/);
  });
});

describe('F29 -- the internal done asks its plan pick and its deletions as one batch', () => {
  const text = () => wb('skills', 'add-framework--done', 'SKILL.md');

  it('routes through add-interaction and declares it', () => {
    expect(text()).toContain('`add-interaction`');
    expect(text()).toMatch(/<!-- uses:[\s\S]*?- skill: add-interaction[\s\S]*?-->/);
  });

  it('asks every deletion in one batch, not per deletion', () => {
    const t = text();
    expect(t).not.toMatch(/Ask the user, per deletion/);
    expect(t).toMatch(/for every deletion in ONE numbered batch/);
  });
});

describe('F30-F32 -- the shared internal skills point their stops at add-interaction', () => {
  it.each([
    ['add-plan-authoring', /goes out as one numbered item with a RECOMMENDED line \(`add-interaction`\)/],
    ['add-build-ledger', /A hard stop asks through `add-interaction`/],
    ['add-review-discipline', /all in one numbered\s+batch with a RECOMMENDED line each \(`add-interaction`\)/],
  ])('%s routes its stop through add-interaction and declares it', (name, phrase) => {
    const t = wb('skills', name, 'SKILL.md');
    expect(t).toMatch(phrase);
    expect(t).toMatch(/<!-- uses:[\s\S]*?- skill: add-interaction[\s\S]*?-->/);
  });
});

describe('F33-F37 -- release, backlog, commit, building-commands and the schema text', () => {
  it.each([
    ['commands', 'add-framework--release.md', /ONE numbered batch \(`add-interaction`\)/],
    ['skills', 'add-commit/SKILL.md', /one numbered item with a RECOMMENDED line \(`add-interaction`\)/],
    ['skills', 'building-commands/SKILL.md', /### A Stop That Asks/],
  ])('%s/%s asks through add-interaction and declares it', (dir, file, phrase) => {
    const t = wb(dir, file);
    expect(t).toMatch(phrase);
    expect(t).toMatch(/<!-- uses:[\s\S]*?- skill: add-interaction[\s\S]*?-->/);
  });

  it('the release merges the type and the bump into one batch', () => {
    const t = wb('commands', 'add-framework--release.md');
    expect(t).not.toMatch(/Ask user: "Release type/);
    expect(t).not.toMatch(/Ask user to choose\. Store as/);
  });

  it('the workbench schema mirror says question batch, and the product schema is untouched', () => {
    const mirror = wb('skills', 'add-final-report', 'references', 'result-block.schema.json');
    expect(mirror).toMatch(/numbered question batch/);
    const product = readNorm(path.join(CODEADD, 'agent-mode', 'result.schema.json'));
    expect(product).not.toMatch(/numbered question batch/);
  });
});

describe('F38-F39 -- the injection skill and AGENTS.md carry the new rules', () => {
  const agents = () => readNorm(path.join(ROOT, 'AGENTS.md'));

  it('add-framework-injection allows the agent-mode fallbacks and states placeholder resolution', () => {
    const t = wb('skills', 'add-framework-injection', 'SKILL.md');
    expect(t).toMatch(/Only `add-plan` step-list and the `agent-mode\.\*` slots use a nonempty fallback/);
    expect(t).not.toMatch(/Only `add-plan` step-list uses the nonempty fallback/);
    expect(t).toMatch(/placeholders are resolved per provider at install/);
    expect(t).toMatch(/the anchor has no `next` line and the slot only inserts/);
  });

  it('AGENTS.md lists agent-mode in the feature table, with the 12 commands', () => {
    const t = agents();
    const row = t.split('\n').find((l) => l.startsWith('| `agent-mode` |'));
    expect(row).toBeTruthy();
    expect(row).toContain('disabled');
    for (const c of Object.keys(AGENT_SLOTS)) expect(row, c).toContain(c);
  });

  it('AGENTS.md points to the three interaction skills', () => {
    const t = agents();
    expect(t).toContain('| How an internal stop asks the user | `add-interaction` |');
    expect(t).toMatch(/`add--human-interaction` \/ `add--agent-interaction`/);
  });

  it('the generated inventory block was not hand-edited (it is current)', () => {
    const t = agents();
    expect(t).toContain('"add--human-interaction"');
    expect(t).toContain('"add--agent-interaction"');
    expect(t).toMatch(/"fragments":\[[^\]]*"agent-mode"/);
  });
});

// ---------------------------------------------------------------------------
// L3 -- combination matrix over the toggles that share commands with agent-mode
// ---------------------------------------------------------------------------
describe('L3 -- agent-mode combined with the other features', () => {
  const matrixFixture = treeFixture({
    prefix: 'agent-mode-matrix-',
    copy: [
      ...Object.values(PROVIDERS).map((meta) => ({ src: meta.src, dest: meta.dest, optional: true })),
      ...Object.values(PROVIDERS).filter((meta) => meta.agentsSrc).map((meta) => ({ src: meta.agentsSrc, dest: meta.agentsDest ?? meta.dest, optional: true })),
      { src: 'framwork/.codeadd', dest: '.codeadd' },
    ],
    manifest: {
      at: '.codeadd/manifest.json',
      data: { version: '0.0.0', providers: Object.keys(PROVIDERS), features: {}, plugins: {}, hashes: {} },
    },
    normalize: true,
  });
  let tmp;
  beforeEach(() => { tmp = matrixFixture.root(); });
  afterEach(() => matrixFixture.cleanup());
  afterAll(() => matrixFixture.dispose());

  const commandFileList = () => {
    const refSlots = SIDECAR().slots.filter((s) => s.resource.kind === 'reference');
    const files = CMD_PROVIDERS.flatMap((k) => {
      const p = PROVIDERS[k];
      const cmds = p.commandsSubdir
        ? (fs.existsSync(path.join(tmp, p.dest, p.commandsSubdir))
          ? fs.readdirSync(path.join(tmp, p.dest, p.commandsSubdir)).filter((f) => f.endsWith('.md')).map((f) => path.join(tmp, p.dest, p.commandsSubdir, f))
          : [])
        : Object.keys(AGENT_SLOTS)
          .map((cmd) => path.join(tmp, p.dest, commandRelPath(p, cmd)))
          .filter((f) => fs.existsSync(f));
      const refs = refSlots.map((s) => slotTargetFile(tmp, k, s)).filter((f) => f && fs.existsSync(f));
      return [...cmds, ...refs];
    });
    return [...new Set(files)];
  };
  const snapshot = () => Object.fromEntries(commandFileList().map((f) => [f, fs.readFileSync(f, 'utf8')]));
  const OTHERS = ['tdd-pipeline', 'qa-pipeline', 'docs-pruning'];

  it('L3.1 with every feature on, each agent-mode member lands exactly once per command and no fallback survives', () => {
    for (const f of Object.keys(FEATURES)) enableFeature(tmp, f);
    for (const key of CMD_PROVIDERS) {
      for (const command of Object.keys(AGENT_SLOTS)) {
        for (const s of agentSlotsOf(command)) {
          const file = slotTargetFile(tmp, key, s);
          if (!file || !fs.existsSync(file)) continue;
          const text = fs.readFileSync(file, 'utf8');
          const member = resolvePlaceholders(memberBody(command, s.id.slice('agent-mode.'.length)), PROVIDERS[key]).trim();
          expect(text.split(member).length - 1, `${command} ${s.id} member count on ${key}`).toBe(1);
          expect(text, `${command} ${s.id} fallback on ${key}`).not.toContain(resolvePlaceholders(s.fallback, PROVIDERS[key]).trim());
        }
      }
    }
  });

  it('L3.3 disabling another feature leaves agent-mode byte-identical', () => {
    enableFeature(tmp, 'agent-mode');
    const before = snapshot();
    enableFeature(tmp, 'docs-pruning');
    expect(snapshot()).not.toEqual(before);
    disableFeature(tmp, 'docs-pruning');
    expect(snapshot()).toEqual(before);
  });

  it('L3.4 the order the features are enabled in does not change a byte', () => {
    for (const f of ['agent-mode', ...OTHERS]) enableFeature(tmp, f);
    const forward = snapshot();
    for (const f of [...OTHERS, 'agent-mode']) disableFeature(tmp, f);
    for (const f of [...OTHERS, 'agent-mode']) enableFeature(tmp, f);
    expect(snapshot()).toEqual(forward);
  }, 30000);

  it('L3.5 enabling everything and disabling everything restores the fixture render byte for byte', () => {
    const pristine = snapshot();
    for (const f of Object.keys(FEATURES)) enableFeature(tmp, f);
    for (const f of Object.keys(FEATURES).reverse()) disableFeature(tmp, f);
    expect(snapshot()).toEqual(pristine);
  }, 30000);
});

// ---------------------------------------------------------------------------
// All 6 providers receive unbaked command/reference builds and v2 slot injection
// ---------------------------------------------------------------------------
describe('all 6 providers receive unbaked builds and v2 slot injection', () => {
  it('provider-map.json enables feature injection across all 6 providers', () => {
    expect(CMD_PROVIDERS.sort()).toEqual(Object.keys(PROVIDERS).sort());
    for (const k of CMD_PROVIDERS) expect(PROVIDER_MAP[k].featureInjection, k).not.toBe(false);
  });

  const builtTarget = (key, slot) => {
    const p = PROVIDER_MAP[key];
    if (slot.resource.kind === 'reference') {
      return fs.existsSync(path.join(ROOT, p.dir, 'skills', ...slot.resource.name.split('/')))
        ? readNorm(path.join(ROOT, p.dir, 'skills', ...slot.resource.name.split('/')))
        : null;
    }
    const pattern = p.commands.replace('{name}', slot.resource.name);
    const file = path.join(ROOT, p.commandsDir || p.dir, pattern);
    return fs.existsSync(file) ? readNorm(file) : null;
  };
  const resolved = (key, text) => resolveResourcePaths(text, PROVIDER_MAP[key]).trim();

  it.each(CMD_PROVIDERS.flatMap((key) => Object.keys(AGENT_SLOTS).map((command) => [key, command])))(
    '%s: %s leaves the slots empty in the build (the CLI renders them at install)',
    (key, command) => {
      for (const s of agentSlotsOf(command)) {
        const text = builtTarget(key, s);
        if (text === null) continue;
        expect(text, `${s.id} on ${key}`).not.toContain(resolved(key, s.fallback));
      }
    },
  );
});

describe('L4.2 -- no internal stage still says one-at-a-time', () => {
  it('the internal pipeline artefacts carry no one-at-a-time, structured-tool or option-table instruction', () => {
    const files = [
      ['skills', 'add-framework--brainstorm', 'SKILL.md'], ['skills', 'add-framework--plan', 'SKILL.md'],
      ['skills', 'add-framework--build', 'SKILL.md'], ['skills', 'add-framework--done', 'SKILL.md'],
      ['skills', 'add-plan-authoring', 'SKILL.md'], ['skills', 'add-build-ledger', 'SKILL.md'],
      ['skills', 'add-review-discipline', 'SKILL.md'], ['skills', 'add-commit', 'SKILL.md'],
      ['commands', 'add-framework--release.md'],
    ];
    const banned = /one[- ](?:question[- ])?(?:at[- ]a[- ]time|per[- ](?:turn|message))|ONE clarifying|AskUserQuestion|structured-question tool/i;
    // A prohibition of the tool ("No structured-question tool") is the rule, not a leftover of the old one.
    const withoutProhibitions = (t) => t.replace(/(?:\bno|never call a|DO NOT USE: A) structured-question tool/gi, '');
    const hits = files.filter((f) => banned.test(withoutProhibitions(wb(...f)))).map((f) => f.join('/'));
    expect(hits).toEqual([]);
  });
});

describe('review fixes -- pins the plan listed as gaps', () => {
  it('the derived totals equal the slot map of this file, not just each other', () => {
    const slots = Object.values(AGENT_SLOTS).reduce((n, ids) => n + ids.length, 0);
    expect(agentModePointsForTest()).toBe(slots);
  });

  it('the agent skill tells a bot where the invocation goes, and the staging member overrides the Rules line', () => {
    expect(readNorm(path.join(SKILLS, 'add--agent-interaction', 'SKILL.md'))).toMatch(/hold the next command's invocation behind an offer or a question/);
    expect(memberBody('add-review', 'staging-consent')).toMatch(/overrides the Rules line/);
  });

  it('the guide says the flag takes effect on all six providers, and which result event counts', () => {
    const text = readNorm(path.join(ROOT, 'agent-mode', 'README.md'));
    const claudeGuide = readNorm(path.join(ROOT, 'agent-mode', 'harnesses', 'claude-code.md'));
    expect(text).toMatch(/takes effect on all six supported providers/);
    expect(claudeGuide).toMatch(/The last one is the run's result/);
  });
});
