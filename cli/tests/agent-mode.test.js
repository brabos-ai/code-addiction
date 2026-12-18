import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { copyRelease } from '../src/release-copy.js';
import { PROVIDERS } from '../src/providers.js';

const { validateResultBlock } = createRequire(import.meta.url)('../../scripts/tests/result-block-schema.cjs');

/**
 * Product agent mode (ticket 0031B) — static reads only.
 *
 * `framwork/.codeadd/agent-mode/` ships a result schema and a bot guide. The schema is a second copy of
 * the workbench one with product descriptions, so equality is held HERE: remove `description` at every
 * depth and deep-equal the rest, which compares `required`, every `properties` key set, `type`, `enum`,
 * `const`, `additionalProperties` and `title` in one assertion.
 */
const ROOT = path.resolve(import.meta.dirname, '..', '..');
const SOURCE = path.join(ROOT, 'framwork', '.codeadd');
const PRODUCT_AGENT_MODE = path.join(SOURCE, 'agent-mode');
const PRODUCT_SCHEMA = path.join(PRODUCT_AGENT_MODE, 'result.schema.json');
const AGENT_MODE_ROOT = path.join(ROOT, 'agent-mode');
const GUIDE = path.join(AGENT_MODE_ROOT, 'README.md');
const CLAUDE_GUIDE = path.join(AGENT_MODE_ROOT, 'harnesses', 'claude-code.md');
const ANTIGRAV_GUIDE = path.join(AGENT_MODE_ROOT, 'harnesses', 'antigravity.md');
const WORKBENCH_SCHEMA = path.join(ROOT, 'workbench', 'skills', 'add-final-report', 'references', 'result-block.schema.json');

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

/** The value with every `description` key removed, at every depth. */
function withoutDescriptions(node) {
  if (Array.isArray(node)) return node.map(withoutDescriptions);
  if (node === null || typeof node !== 'object') return node;
  return Object.fromEntries(
    Object.entries(node).filter(([k]) => k !== 'description').map(([k, v]) => [k, withoutDescriptions(v)]),
  );
}

/** Every file under `dir`, recursively. */
function filesUnder(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? filesUnder(p) : [p];
  });
}

const SAMPLES = {
  done: { status: 'done', needs_approval: false, reason: null, next_step: null },
  stopped: { status: 'stopped', needs_approval: false, reason: 'A gate ended the run.', next_step: null },
  'needs-approval': { status: 'needs-approval', needs_approval: true, reason: 'Waiting on an answer.', next_step: 'Which scope?' },
  failed: { status: 'failed', needs_approval: false, reason: 'An unplanned error.', next_step: null },
};

const sample = (overrides) => JSON.stringify({
  v: 1, stage: 'add-build', branch: null, commits: [], tests: null, pr: null, ci: null, ...overrides,
});

describe('product agent mode', () => {
  it('L1.1 the product schema parses as JSON and carries no $schema key', () => {
    const schema = readJson(PRODUCT_SCHEMA);
    expect(schema).not.toHaveProperty('$schema');
  });

  it('L1.2 equals the workbench schema once every description is removed, at every depth', () => {
    // 0075B, F8: the product schema drops the board-write field `ticket`; the workbench copy drops it in
    // F13. Until then both sides are compared without it. F13 removes this helper and compares them whole.
    const withoutTicket = (schema) => {
      const copy = structuredClone(schema);
      delete copy.properties.ticket;
      copy.required = copy.required.filter((key) => key !== 'ticket');
      return copy;
    };
    expect(withoutTicket(withoutDescriptions(readJson(PRODUCT_SCHEMA)))).toEqual(
      withoutTicket(withoutDescriptions(readJson(WORKBENCH_SCHEMA))),
    );
  });

  it('L1.2b 0075B the product schema declares no board-write field and rejects a block that carries one', () => {
    const schema = readJson(PRODUCT_SCHEMA);
    expect(schema.properties).not.toHaveProperty('ticket');
    expect(schema.required).not.toContain('ticket');
    // additionalProperties:false is what turns an unknown `ticket` key into a rejection.
    expect(schema.additionalProperties).toBe(false);
    const block = JSON.parse(sample({ status: 'done', needs_approval: false, reason: null, next_step: null, ticket: null }));
    const declared = new Set(Object.keys(schema.properties));
    expect(Object.keys(block).filter((key) => !declared.has(key))).toEqual(['ticket']);
  });

  it('L1.3 one sample per status passes validateResultBlock, and the samples cover the schema status enum', () => {
    const statuses = readJson(PRODUCT_SCHEMA).properties.status.enum;
    expect(Object.keys(SAMPLES).sort()).toEqual([...statuses].sort());
    for (const [status, overrides] of Object.entries(SAMPLES)) {
      const result = validateResultBlock(sample(overrides));
      expect(result.reasons, `sample for ${status}`).toEqual([]);
      expect(result.ok).toBe(true);
    }
  });

  it('L1.4 every /add-* command named in the guide is a command in provider-map.json', () => {
    const commands = Object.keys(readJson(path.join(ROOT, 'framwork', 'provider-map.json')).commands);
    const docs = [GUIDE, CLAUDE_GUIDE, ANTIGRAV_GUIDE];
    for (const doc of docs) {
      const named = [...new Set(fs.readFileSync(doc, 'utf8').match(/\/add-[a-z][a-z-]*/g) ?? [])];
      expect(named.length, `${path.basename(doc)} names no /add-* command`).toBeGreaterThan(0);
      for (const name of named) {
        expect(commands, `${path.basename(doc)} names ${name}, which is not a product command`).toContain(name.slice(1));
      }
    }
  });

  it('L1.5 no command, skill or agent source mentions json-schema or result block', () => {
    // A regression guard: the contract is the schema the caller passes, never an instruction in a prompt.
    // Scans exactly these three trees — never agent-mode/ (the guide names the flag), fragments or output.
    const files = ['commands', 'skills', 'agents'].flatMap((d) => filesUnder(path.join(SOURCE, d)));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const text = fs.readFileSync(file, 'utf8');
      expect(text, `${path.relative(ROOT, file)} mentions json-schema`).not.toMatch(/json-schema/i);
      expect(text, `${path.relative(ROOT, file)} mentions result block`).not.toMatch(/result block/i);
    }
  });

  it('L2.4 the guide presents claude -p as an example other providers can reproduce, and names no board or tracker mirror', () => {
    const guide = fs.readFileSync(GUIDE, 'utf8');
    expect(guide).not.toMatch(/Claude Code only/i);
    expect(guide).not.toMatch(/No other provider supports this/i);
    expect(guide).toMatch(/Codex/);
    expect(guide).toMatch(/OpenCode/);
    expect(guide).toMatch(/own documentation/i);
    // 0075B, F8: section 9 "Mirror the board" and its Notion example are gone; the guide names no board.
    expect(guide).not.toMatch(/Mirror the board|backlog-cli|backlog-commit|board-management|awaiting-release/);
    // 0076B, F6: Notion returns only as the optional section 10, so its ban stops at that heading.
    const section10 = guide.indexOf('## 10.');
    expect(guide.slice(0, section10 === -1 ? undefined : section10)).not.toMatch(/Notion/);
    // 0077F, F5: section 10 names the old board file, folder and branch to migrate them, so the ban stops there too.
    expect(guide.slice(0, section10 === -1 ? undefined : section10)).not.toMatch(/board/i);
  });

  it('L1.7 the codeadd-shell block of add-wiki.md points at the guide', () => {
    const wiki = fs.readFileSync(path.join(SOURCE, 'commands', 'add-wiki.md'), 'utf8');
    const block = wiki.match(/\[\/\/\]: # \(codeadd-shell:start\)([\s\S]*?)\[\/\/\]: # \(codeadd-shell:end\)/);
    expect(block, 'codeadd-shell block not found in add-wiki.md').not.toBeNull();
    expect(block[1]).toContain('.codeadd/agent-mode/result.schema.json');
    expect(block[1]).toContain('https://github.com/brabos-ai/code-addiction/tree/main/agent-mode');
  });

  it('L1.8 the guide states the resume and worktree rules and no claude -c', () => {
    const guide = fs.readFileSync(CLAUDE_GUIDE, 'utf8');
    expect(guide).not.toContain('claude -c');
    for (const anchor of ['--resume <session_id>', '.jsonl', 'worktree']) expect(guide).toContain(anchor);
  });

  it('L1.9 the status description says a stop or refusal is never done and names the refusal on main', () => {
    const status = readJson(PRODUCT_SCHEMA).properties.status.description;
    expect(status).toContain('is stopped, never done');
    expect(status).toMatch(/refus\w* to run on main/);
  });

  it('L1.11 guide section 1 names the permissions a headless run needs and never recommends bypassPermissions as the default', () => {
    const guide = fs.readFileSync(CLAUDE_GUIDE, 'utf8');
    const section = guide.slice(guide.indexOf('## 1.'), guide.indexOf('## 2.'));
    expect(section).toMatch(/permission/i);
    expect(section).toContain('--allowedTools');
    expect(section).toContain('--disallowedTools "Edit" "Write" "NotebookEdit"');
    expect(section).toContain('.claude/skills/');
    expect(section).toContain('Bash(node:*)');
    expect(section).toMatch(/permission mode/i);
    // every sentence naming bypassPermissions says it is not the recommended default
    const sentences = guide.split(/(?<=[.!?])\s+|\n+/).filter((t) => /bypassPermissions/.test(t));
    expect(sentences.length).toBeGreaterThan(0);
    for (const sentence of sentences) expect(sentence, sentence).toMatch(/\bnot\b|never/i);
  });

  it('L1.10 guide section 1 carries the exit-code check for bash and PowerShell and says claude -p exits 0', () => {
    const guide = fs.readFileSync(CLAUDE_GUIDE, 'utf8');
    const section = guide.slice(guide.indexOf('## 1.'), guide.indexOf('## 2.'));
    for (const anchor of ["jq -e '.structured_output.status == \"done\"'", 'ConvertFrom-Json', "-ne 'done'", 'exit 1', 'claude -p` itself exits 0']) expect(section).toContain(anchor);
  });

  it('L4.1 harnesses/claude-code.md carries the proposed Claude Code model map', () => {
    const guide = fs.readFileSync(CLAUDE_GUIDE, 'utf8');
    expect(guide).toMatch(/proposal/i);
    for (const anchor of ['Fable 5.2', 'Opus 5.5', 'Sonnet 5.5', 'Haiku 5.5']) expect(guide).toContain(anchor);
  });

  it('L4.2 harnesses/antigravity.md carries terms compliance, Gemini-only lock, silent-deny guard, and model map', () => {
    const guide = fs.readFileSync(ANTIGRAV_GUIDE, 'utf8');
    for (const anchor of [
      'agy -p',
      '--output-format json',
      '--json-schema .codeadd/agent-mode/result.schema.json',
      '--conversation <conversation_id>',
      '~/.gemini/antigravity-cli/settings.json',
      'build-setup.cjs --worktree',
      'GEMINI_API_KEY',
      '2026-12-01',
      'unmodified',
      'OAuth token',
      'One person per account',
      'Gemini 4 Neon',
      'Gemini 4 Carbon',
      'Gemini 4 Hydrogen',
      'Orchestrator',
      'gemini-pro-orchestrator-neon',
      'gemini-4-neon-high',
      'gemini-4-hydrogen-high',
      'Como usar cada modelo e esforço (pt-BR)',
      'inherit',
      'stderr',
      'ACP',
      '/swarm',
      'Remote Agents',
    ]) expect(guide, `antigravity.md missing ${anchor}`).toContain(anchor);
    const skipSentences = guide.split(/(?<=[.!?])\s+|\n+/).filter((t) => /--dangerously-skip-permissions/.test(t));
    expect(skipSentences.length).toBeGreaterThan(0);
    for (const s of skipSentences) expect(s, s).toMatch(/\bnot\b|never/i);
    expect(guide).toMatch(/proposal/i);
    expect(guide).toMatch(/never[\s\S]{0,80}Claude models/i);
  });

  it('L4.3 README.md hub links both harness guides and enables Antigravity agent-mode', () => {
    const guide = fs.readFileSync(GUIDE, 'utf8');
    expect(guide).toContain('agent-mode/harnesses/claude-code.md');
    expect(guide).toContain('agent-mode/harnesses/antigravity.md');
    expect(guide).toMatch(/Claude Code, Cursor, OpenCode, and Antigravity/);
    expect(guide).toMatch(/Codex and ZCode/);
    expect(guide).toMatch(/co-installed with Antigravity[\s\S]{0,160}bot wording/i);
    expect(guide).not.toMatch(/agy -p[\s\S]{0,80}out of\s+scope/i);
  });

  it('L2.1 framwork/.codeadd/agent-mode/ contains only result.schema.json and agent-mode/protocol/ does not exist', () => {
    const files = filesUnder(PRODUCT_AGENT_MODE).map((f) => path.relative(ROOT, f).split(path.sep).join('/'));
    expect(files).toEqual(['framwork/.codeadd/agent-mode/result.schema.json']);
    expect(fs.existsSync(path.join(AGENT_MODE_ROOT, 'protocol'))).toBe(false);
  });

  it('L1.12 root agent-mode/README.md distinguishes orchestration layer from agent-mode feature and links result.schema.json', () => {
    const guide = fs.readFileSync(GUIDE, 'utf8');
    expect(guide).toContain('../framwork/.codeadd/agent-mode/result.schema.json');
    expect(guide).toMatch(/never[^\n]*installed/i);
    expect(guide).toContain('agent-mode/skills/codeadd-pm/SKILL.md');
    expect(guide).toContain('agent-mode/skills/codeadd-tech-lead/SKILL.md');
    expect(guide).toMatch(/in the bot's instructions or memory/i);
    expect(guide).toMatch(/overridable per card/i);
  });
});

/**
 * Agent team roles (ticket 0054B) — a team section in the guide and two role files.
 *
 * Test names carry a `T` prefix: `L1.1`–`L1.10` above are taken, and a reused name would collide.
 * Every check reads files; T2.1 also installs into a temp dir it deletes at the end.
 */
const ROLES = ['codeadd-pm', 'codeadd-tech-lead'];
const roleText = (name) => fs.readFileSync(path.join(AGENT_MODE_ROOT, 'skills', name, 'SKILL.md'), 'utf8');
const ROLE_HEADINGS = ['## Commands', '## Boundaries', '## When to stop and ask', '## Summary format'];

describe('agent team roles', () => {
  it.each(ROLES)('T1.1 skills/%s/SKILL.md exists with portable frontmatter and carries the four role headings exactly once', (name) => {
    const text = roleText(name);
    const fmMatch = text.match(/^---\n([\s\S]*?)\n---\n/);
    expect(fmMatch, `${name}/SKILL.md missing YAML frontmatter`).not.toBeNull();
    const keys = fmMatch[1].split('\n').filter(Boolean).map((l) => l.split(':')[0].trim());
    expect(keys.sort()).toEqual(['description', 'name']);
    expect(fmMatch[1]).toContain(`name: ${name}`);
    for (const heading of ROLE_HEADINGS) {
      expect(text.split('\n').filter((line) => line.trim() === heading), `${name}/SKILL.md heading ${heading}`).toHaveLength(1);
    }
  });

  it('T1.2 every /add-* command named in a role file is a command in provider-map.json', () => {
    const commands = Object.keys(readJson(path.join(ROOT, 'framwork', 'provider-map.json')).commands);
    const named = [...new Set(ROLES.flatMap((name) => roleText(name).match(/\/add-[a-z][a-z-]*/g) ?? []))];
    expect(named.length, 'the role files name no /add-* command').toBeGreaterThan(0);
    for (const name of named) {
      expect(commands, `a role file names ${name}, which is not a product command`).toContain(name.slice(1));
    }
  });

  it('T1.3 codeadd-tech-lead/SKILL.md names its commands and the review rules, and makes /add-review optional', () => {
    const text = roleText('codeadd-tech-lead');
    for (const anchor of [
      '/add-plan', '/add-build', '/add-review', '/add-done', '/add-hotfix',
      'Final review:', 'blocked N', 'Ruling:', 'agent-mode/harnesses/',
      'codeadd-pm', 'code-addiction',
    ]) {
      expect(text, `codeadd-tech-lead/SKILL.md names ${anchor}`).toContain(anchor);
    }
    expect(text).toContain("`/add-review` is optional");
    expect(text).not.toContain("/add-pull-request");
    expect(text).toMatch(/never[\s\S]{0,60}directly edit/i);
    expect(text).toMatch(/return the PR[\s\S]{0,80}codeadd-pm/i);
  });

  it('T1.4 codeadd-pm/SKILL.md names its commands, the intent file handoff, and that it never implements', () => {
    const text = roleText('codeadd-pm');
    for (const anchor of ['/add-brainstorm', '/add-new', '-intent.md', 'about.md', 'Delivery Validation & Merge Approval']) {
      expect(text, `codeadd-pm/SKILL.md names ${anchor}`).toContain(anchor);
    }
    expect(text).toMatch(/never implements?/i);
  });

  it.each(ROLES)('T1.5 skills/%s/SKILL.md carries the intent file and feature folder handoff, with no board branch', (name) => {
    const text = roleText(name);
    for (const anchor of ['-intent.md', 'about.md', '.codeadd/docs/features/<id>-<slug>/']) expect(text, `${name}/SKILL.md names ${anchor}`).toContain(anchor);
    expect(text).not.toMatch(/\bboard\b|backlog-(cli|commit)|shaped|\bticket/i);
  });

  it('T1.6 the guide has section 9, with the team rules, and sections 1 to 8 are still there', () => {
    const guide = fs.readFileSync(GUIDE, 'utf8');
    const start = guide.indexOf('## 9. Work as a team of agents');
    expect(start, 'the guide has no section 9').toBeGreaterThan(-1);
    // Section 9 ends where section 10 starts; without that bound its not-contain rules would read section 10.
    const end = guide.indexOf('## 10.', start);
    const section = guide.slice(start, end === -1 ? undefined : end);
    for (const anchor of [
      'section 2', '-intent.md', '/add-review',
      'agent-mode/skills/codeadd-pm/SKILL.md', 'agent-mode/skills/codeadd-tech-lead/SKILL.md',
    ]) {
      expect(section, `section 9 names ${anchor}`).toContain(anchor);
    }
    expect(section).not.toMatch(/backlog-commit|ERROR=board-locked|RECOVERY_REF|rebase-conflict|push-refused|fetch-failed/);
    // These two are the detail of section 2's list. Naming them again is the copy the drift risk warns about.
    expect(section).not.toContain('--continue');
    expect(section).not.toContain('.jsonl');
    for (let n = 1; n <= 9; n++) expect(guide, `section ${n}`).toMatch(new RegExp(`^## ${n}\\. `, 'm'));
  });

  it('T2.1 an install copies only result.schema.json under .codeadd/agent-mode/ and zero orchestration skills', () => {
    const zip = new AdmZip();
    for (const file of filesUnder(PRODUCT_AGENT_MODE)) {
      zip.addFile(`framwork/.codeadd/${path.relative(path.join(SOURCE), file).split(path.sep).join('/')}`, fs.readFileSync(file));
    }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-mode-install-'));
    try {
      copyRelease(zip, dir, [PROVIDERS.claude, PROVIDERS.antigrav]);
      const installedSchema = path.join(dir, '.codeadd', 'agent-mode', 'result.schema.json');
      expect(fs.existsSync(installedSchema)).toBe(true);
      expect(fs.readFileSync(installedSchema)).toEqual(fs.readFileSync(PRODUCT_SCHEMA));
      const installedUnderAgentMode = filesUnder(path.join(dir, '.codeadd', 'agent-mode')).map((f) => path.relative(dir, f).split(path.sep).join('/'));
      expect(installedUnderAgentMode).toEqual(['.codeadd/agent-mode/result.schema.json']);
      for (const rel of [
        '.codeadd/agent-mode/README.md',
        '.codeadd/agent-mode/harnesses',
        '.codeadd/agent-mode/roles',
        '.codeadd/agent-mode/skills',
        '.claude/skills/codeadd-pm',
        '.claude/skills/codeadd-tech-lead',
        '.agents/skills/codeadd-pm',
        '.agents/skills/codeadd-tech-lead',
      ]) {
        expect(fs.existsSync(path.join(dir, rel)), `${rel} must not be installed`).toBe(false);
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('L1.13 both role skills define 3 autonomy levels, configuration/default, universal guardrails, PM merge gate, and Claude Code tool enforcement', () => {
    for (const name of ROLES) {
      const text = roleText(name);
      for (const anchor of [
        'Supervisionado', 'Balanceado', 'Autônomo',
        "in the bot's instructions or memory", 'overridable per card',
        'Universal Irreversible-Action Guardrails',
        'Production deploy / release publication',
        'Destructive deletions',
        'Major architecture or product direction changes',
        '--disallowedTools "Edit" "Write" "NotebookEdit"',
        '--allowedTools',
        'Bash',
      ]) {
        expect(text, `${name}/SKILL.md missing ${anchor}`).toContain(anchor);
      }
    }
  });
});

describe('product PM refined-card standard (0081F)', () => {
  const GUIDE_TEXT = () => fs.readFileSync(GUIDE, 'utf8');
  const refined = () => {
    const text = roleText('codeadd-pm');
    const lines = text.split('\n');
    expect(lines.filter((l) => l.trim() === '## Refined card'), 'exactly one ## Refined card heading').toHaveLength(1);
    const start = text.indexOf('\n## Refined card\n') + 1;
    const next = text.indexOf('\n## ', start + 5);
    return text.slice(start, next === -1 ? undefined : next);
  };

  it('L1.3 codeadd-pm/SKILL.md has a Refined card section naming the six parts, the four parts, and the size and view rules', () => {
    const sec = refined();
    for (const anchor of ['Problem', 'Objective', 'What we expect', 'Decided', 'Open', 'Acceptance criteria', 'WHEN', 'THEN',
      'moment of use', 'output example', 'fictitious', 'done when', 'out of scope', 'one line', 'open feature', 'card body']) {
      expect(sec.toLowerCase(), `Refined card names ${anchor}`).toContain(anchor.toLowerCase());
    }
    expect(sec).toMatch(/never (say|says|how)[^\n]*implement/i);
    expect(sec).toMatch(/no (intent )?subpage/i);
    expect(sec).toMatch(/recommendation/i);
  });

  it('L1.4 codeadd-pm/SKILL.md names the Backlog to /add-new flow and leaves cards with an intent subpage as they are', () => {
    const sec = refined();
    expect(sec).toContain('Backlog');
    expect(sec).toContain('/add-new');
    expect(sec).toMatch(/already (has|have|hold|holds)[^\n]*subpage[^\n]*(stay|as they are)/i);
  });

  it('L1.5 codeadd-tech-lead/SKILL.md reads the card body with Notion, and the intent file without', () => {
    const text = roleText('codeadd-tech-lead');
    expect(text).toContain('card body');
    expect(text).toContain('no card is assigned');
    expect(text).toContain('-intent.md');
  });

  it('L1.6 the guide section 10 says the card body is the intent and points at skills/codeadd-pm/SKILL.md', () => {
    const guide = GUIDE_TEXT();
    const start = guide.indexOf('## 10. Track work in Notion (optional)');
    expect(start).toBeGreaterThan(-1);
    const section = guide.slice(start);
    expect(section).toContain('card body');
    expect(section).toContain('agent-mode/skills/codeadd-pm/SKILL.md');
    expect(section).toContain('Refined card');
  });
});
