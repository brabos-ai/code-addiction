import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const CODEADD = path.join(ROOT, 'framwork', '.codeadd');
const CLI_BIN = path.join(ROOT, 'cli', 'bin', 'codeadd.js');
const read = (...parts) => fs.readFileSync(path.join(ROOT, ...parts), 'utf8');

describe('landing plugin & generic Skills: handoff', () => {
  describe('skill & presets', () => {
    const skillDir = path.join(CODEADD, 'plugins', 'landing', 'skills', 'add--landing-pages');
    const presetsDir = path.join(skillDir, 'references', 'presets');

    it('ships lean SKILL.md and the exact 4 presets (no lead-capture)', () => {
      const skillText = fs.readFileSync(path.join(skillDir, 'SKILL.md'), 'utf8');
      const skillLines = skillText.split('\n').length;
      expect(skillLines).toBeLessThanOrEqual(270);

      const files = fs.readdirSync(presetsDir).sort();
      expect(files).toEqual([
        'infoproduct-launch.md',
        'minimal.md',
        'saas-modern.md',
        'vsl.md',
      ]);
      expect(fs.existsSync(path.join(presetsDir, 'lead-capture.md'))).toBe(false);

      for (const file of files) {
        const lines = fs.readFileSync(path.join(presetsDir, file), 'utf8').split('\n').length;
        expect(lines, `${file} line count`).toBeLessThanOrEqual(120);
      }

      for (const expected of [
        '## Preset Router',
        '## Visual & Conversion Precedence',
        '## Conversion Rate Optimization (CRO)',
        '## Copywriting Standards',
        '## Offer Architecture',
        '## Dedicated `design.md` Block',
        '## Technical, Performance, SEO, A11y & Tracking',
        '## Review & Audit Rubric',
        '## Attributions (MIT License)',
      ]) {
        expect(skillText).toContain(expected);
      }
    });

    it('attributes only confirmed MIT sources and excludes unverified/Commons-Clause ones', () => {
      const skillText = fs.readFileSync(path.join(skillDir, 'SKILL.md'), 'utf8');
      for (const mitRepo of [
        'coreyhaines31/marketingskills',
        'mbfinotti/advertising-skills',
        'mengto/skills',
        'onewave-ai/claude-skills',
        'wondelai/skills',
        'yashaiguy-dev/sales-page-copywriting-skill',
        'coleschaffer/copywritingskills-rmbc',
        'dmend3z/tribo-skills',
        'nutlope/hallmark',
        'addyosmani/web-quality-skills',
      ]) {
        expect(skillText).toContain(`https://github.com/${mitRepo}`);
        expect(skillText).toContain('MIT');
      }
      for (const forbidden of ['ncklrs', 'spirit-sh', 'React Bits', 'buruviqis88']) {
        expect(skillText).not.toContain(forbidden);
      }
    });
  });

  describe('schemas & generic Skills: handoff', () => {
    it('narrows add--doc-schemas voice exception to the design.md LP block only and keeps marketing retired', () => {
      const docSchemas = read('framwork/.codeadd/skills/add--doc-schemas/SKILL.md');
      expect(docSchemas).toContain('## Landing Page — Structure & Copy (preset: <name>)');
      expect(docSchemas).toMatch(/honest scarcity/i);
      expect(docSchemas).toMatch(/verifiable proof/i);
      expect(docSchemas).toContain('~~`marketing`~~ | **retired**');
      expect(fs.existsSync(path.join(CODEADD, 'skills/add--doc-schemas/references/marketing.md'))).toBe(false);

      const featureDesign = read('framwork/.codeadd/skills/add--doc-schemas/references/schemas/feature-design.md');
      expect(featureDesign).toContain('Landing Page — Structure & Copy (preset: <name>)');
      expect(featureDesign.indexOf('Landing Page — Structure & Copy')).toBeLessThan(
        featureDesign.indexOf('## Design Contract') > -1
          ? featureDesign.indexOf('## Design Contract')
          : featureDesign.indexOf('**`## Design Contract`**'),
      );

      const featureSchema = read('framwork/.codeadd/skills/add--doc-schemas/references/schemas/feature.md');
      expect(featureSchema).toContain('- Skills:');
      const intentSchema = read('framwork/.codeadd/skills/add--doc-schemas/references/schemas/brainstorm-intent.md');
      expect(intentSchema).toContain('- Skills:');
      const specSkill = read('framwork/.codeadd/skills/add--feature-specification/SKILL.md');
      expect(specSkill).toContain('- Skills:');
    });

    it('adds generic Skills: handoff to the 5 commands with zero LP fragments or Codex/ZCode injection changes', () => {
      for (const cmd of ['add-brainstorm', 'add-new', 'add-plan', 'add-build', 'add-review']) {
        const src = read('framwork/.codeadd/commands', `${cmd}.md`);
        expect(src, `${cmd}.md missing Skills:`).toContain('- Skills:');
        expect(src, `${cmd}.md hardcodes add--landing-pages`).not.toContain('add--landing-pages');
      }
      expect(fs.existsSync(path.join(CODEADD, 'plugins/landing/fragments'))).toBe(false);

      // Compiled outputs across all 6 provider layouts carry the generic handoff text
      const compiledChecks = [
        'framwork/.claude/commands/add-plan.md',
        'framwork/.cursor/commands/add-plan.md',
        'framwork/.opencode/commands/add-plan.md',
        'framwork/.agents/skills/add-plan/SKILL.md',
        'framwork/.claude/commands/add-build.md',
        'framwork/.agents/skills/add-build/SKILL.md',
        'framwork/.claude/commands/add-review.md',
        'framwork/.agents/skills/add-review/SKILL.md',
        'framwork/.claude/commands/add-brainstorm.md',
        'framwork/.agents/skills/add-brainstorm/SKILL.md',
        'framwork/.claude/commands/add-new.md',
        'framwork/.agents/skills/add-new/SKILL.md',
      ];
      for (const rel of compiledChecks) {
        const content = read(rel);
        expect(content, `${rel} missing Skills: handoff`).toContain('- Skills:');
        expect(content, `${rel} leaked html comment`).not.toContain('<!-- uses:');
      }
    });

    it('invokes feature-skills.cjs and passes FEATURE_SKILLS_AUDIT across source and all 6 provider layouts', () => {
      for (const rel of [
        'framwork/.codeadd/commands/add-plan.md',
        'framwork/.codeadd/commands/add-build.md',
        'framwork/.codeadd/commands/add-review.md',
      ]) {
        const src = read(rel);
        expect(src, `${rel} missing feature-skills.cjs`).toContain('feature-skills.cjs');
        expect(src, `${rel} missing FEATURE_SKILLS_AUDIT`).toContain('FEATURE_SKILLS_AUDIT');
        expect(src, `${rel} missing - Skills:`).toContain('- Skills:');
        expect(src, `${rel} hardcodes add--landing-pages`).not.toContain('add--landing-pages');
      }

      const qaFrag = read('framwork/.codeadd/fragments/qa-pipeline/add-review.md');
      expect(qaFrag).toContain('FEATURE_SKILLS_AUDIT');

      const uxAgentSrc = read('framwork/.codeadd/agents/ux-agent.md');
      expect(uxAgentSrc).toContain('DOMAIN_SKILL=');
      expect(uxAgentSrc).toContain('Domain Skill Rubric');

      const compiledCommands = [
        'framwork/.claude/commands/add-plan.md',
        'framwork/.cursor/commands/add-plan.md',
        'framwork/.opencode/commands/add-plan.md',
        'framwork/.agents/skills/add-plan/SKILL.md',
        'framwork/.claude/commands/add-build.md',
        'framwork/.cursor/commands/add-build.md',
        'framwork/.opencode/commands/add-build.md',
        'framwork/.agents/skills/add-build/SKILL.md',
        'framwork/.claude/commands/add-review.md',
        'framwork/.cursor/commands/add-review.md',
        'framwork/.opencode/commands/add-review.md',
        'framwork/.agents/skills/add-review/SKILL.md',
      ];
      for (const rel of compiledCommands) {
        const content = read(rel);
        expect(content, `${rel} missing feature-skills.cjs`).toContain('feature-skills.cjs');
        expect(content, `${rel} missing FEATURE_SKILLS_AUDIT`).toContain('FEATURE_SKILLS_AUDIT');
        expect(content, `${rel} missing - Skills:`).toContain('- Skills:');
        expect(content, `${rel} leaked html comment`).not.toContain('<!-- uses:');
      }

      const compiledUxAgents = [
        'framwork/.claude/agents/ux-agent.md',
        'framwork/.cursor/agents/ux-agent.md',
        'framwork/.opencode/agents/ux-agent.md',
        'framwork/.antigravity/agents/ux-agent.md',
        'framwork/.zcode/agents/ux-agent.md',
        'framwork/.codex/agents/ux-agent.toml',
      ];
      for (const rel of compiledUxAgents) {
        const content = read(rel);
        expect(content, `${rel} missing DOMAIN_SKILL=`).toContain('DOMAIN_SKILL=');
        expect(content, `${rel} missing Domain Skill Rubric`).toContain('Domain Skill Rubric');
      }

      expect(fs.existsSync(path.join(CODEADD, 'plugins/landing/fragments'))).toBe(false);
    });
  });

  describe('CLI modify, plugins list, and 6-provider preset delivery', () => {
    let cwd;

    beforeEach(() => {
      cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'landing-cli-'));
      fs.mkdirSync(path.join(cwd, '.codeadd', 'plugins'), { recursive: true });
      fs.cpSync(
        path.join(CODEADD, 'plugins', 'landing'),
        path.join(cwd, '.codeadd', 'plugins', 'landing'),
        { recursive: true },
      );
      fs.writeFileSync(
        path.join(cwd, '.codeadd', 'injection-points.json'),
        JSON.stringify({ version: 2, slots: [], points: [] }),
      );
      fs.writeFileSync(
        path.join(cwd, '.codeadd', 'manifest.json'),
        JSON.stringify({
          version: '1.15.0',
          providers: ['claude', 'codex', 'cursor', 'antigrav', 'opencode', 'zcode'],
          plugins: {},
          files: [],
          hashes: {},
        }, null, 2),
      );
    });

    afterEach(() => {
      fs.rmSync(cwd, { recursive: true, force: true });
    });

    it('enables and disables landing via real CLI (`modify` and `plugins`) with zero missing-tool warnings and delivers all presets', () => {
      const enableOut = execFileSync('node', [CLI_BIN, 'modify', '--enable-plugin', 'landing'], {
        cwd,
        encoding: 'utf8',
      });
      expect(enableOut).not.toMatch(/not detected|was not found|has no effect/i);

      const listOut = execFileSync('node', [CLI_BIN, 'plugins', 'list'], {
        cwd,
        encoding: 'utf8',
      });
      expect(listOut).toContain('● landing');
      expect(listOut).not.toMatch(/was not found|has no effect/i);

      for (const root of ['.claude/skills', '.agents/skills', '.cursor/skills', '.opencode/skills']) {
        const dest = path.join(cwd, root, 'add--landing-pages');
        expect(fs.existsSync(path.join(dest, 'SKILL.md')), `${root} SKILL.md`).toBe(true);
        const body = fs.readFileSync(path.join(dest, 'SKILL.md'), 'utf8');
        expect(body).not.toContain('<!--');
        for (const preset of ['saas-modern.md', 'minimal.md', 'vsl.md', 'infoproduct-launch.md']) {
          expect(fs.existsSync(path.join(dest, 'references', 'presets', preset)), `${root} ${preset}`).toBe(true);
        }
      }

      const disableOut = execFileSync('node', [CLI_BIN, 'plugins', 'disable', 'landing'], {
        cwd,
        encoding: 'utf8',
      });
      expect(disableOut).toContain('disabled');

      for (const root of ['.claude/skills', '.agents/skills', '.cursor/skills', '.opencode/skills']) {
        expect(fs.existsSync(path.join(cwd, root, 'add--landing-pages')), `${root} removed`).toBe(false);
      }
    });
  });
});
