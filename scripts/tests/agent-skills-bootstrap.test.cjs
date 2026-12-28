'use strict';
// =============================================================================
// agent-skills-bootstrap.test.cjs — Verifies that every agent dispatched by
// /add-build and /add-review carries the script-driven domain skills bootstrap
// rule in both source (framwork/.codeadd/agents/) and all 6 compiled provider
// outputs (claude, codex, antigrav, opencode, cursor, zcode).
//
// Compiles agents into a temporary directory via buildAgents() so the test
// works both locally and in isolated Docker runs where gitignored provider trees
// are not pre-built; when framwork/.claude exists on disk, checks it as well.
//
// Run: node --test scripts/tests/agent-skills-bootstrap.test.cjs

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const CODEADD = path.join(ROOT, 'framwork', '.codeadd');
const { readMap, buildAgents } = require(path.join(ROOT, 'scripts', 'build.js'));
const MAP = readMap();

const IMPL_AGENTS = [
  'backend-agent',
  'frontend-agent',
  'database-agent',
  'test-agent',
  'fix-agent',
  'e2e-agent',
];

const AUDIT_AGENTS = [
  'reviewer-agent',
  'ux-agent',
  'consistency-agent',
  'qa-agent',
];

const TARGET_AGENTS = [...IMPL_AGENTS, ...AUDIT_AGENTS];

const AGENT_PROVIDERS = Object.entries(MAP.providers)
  .filter(([, p]) => Boolean(p.agents))
  .map(([key, p]) => ({ key, ...p }));

function compiledAgentPath(provider, name) {
  const root = path.join(ROOT, provider.agentsDir || provider.dir);
  return path.join(root, provider.agents.replace('{name}', name));
}

function redirectedMap(tmpOut) {
  const providers = {};
  for (const [key, p] of Object.entries(MAP.providers)) {
    providers[key] = {
      ...p,
      dir: path.relative(ROOT, path.join(tmpOut, key)),
      ...(p.agentsDir
        ? { agentsDir: path.relative(ROOT, path.join(tmpOut, `${key}-agents`)) }
        : {}),
    };
  }
  return { ...MAP, providers };
}

function assertBootstrapRule(content, { label, isAudit }) {
  assert.match(
    content,
    /node \.codeadd\/scripts\/feature-skills\.cjs/,
    `${label}: must call node .codeadd/scripts/feature-skills.cjs`,
  );
  assert.match(
    content,
    /node \.codeadd\/scripts\/status\.cjs/,
    `${label}: must reference node .codeadd/scripts/status.cjs fallback`,
  );
  assert.match(
    content,
    /FEATURE.*DIR|FEATURE\/DIR/i,
    `${label}: must reference FEATURE/DIR line from status.cjs`,
  );
  assert.match(content, /READ_FIRST=/, `${label}: must handle READ_FIRST=`);
  assert.match(content, /FEATURE_SKILLS=none/, `${label}: must handle FEATURE_SKILLS=none`);
  assert.match(content, /SKILL_NOTICE=?/, `${label}: must handle SKILL_NOTICE`);
  assert.doesNotMatch(
    content,
    /landing-page|add--landing-pages|infoproduct/i,
    `${label}: bootstrap rule must stay generic (no landing-page text)`,
  );
  if (isAudit) {
    assert.match(
      content,
      /\[audit\][\s\S]*rubric[\s\S]*findings/i,
      `${label}: audit/validator agent must apply [audit] rubric and report violations as findings`,
    );
  }
}

test('source agent definitions carry uses declarations and generic domain-skills bootstrap', () => {
  for (const name of TARGET_AGENTS) {
    const srcPath = path.join(CODEADD, 'agents', `${name}.md`);
    assert.equal(fs.existsSync(srcPath), true, `missing source agent ${srcPath}`);
    const raw = fs.readFileSync(srcPath, 'utf8');
    const usesMatch = /<!--\s*uses:[\s\S]*?-->/.exec(raw);
    assert.ok(usesMatch, `${name}.md must declare <!-- uses: ... -->`);
    assert.match(usesMatch[0], /- script: feature-skills\.cjs/, `${name}.md uses block missing feature-skills.cjs`);
    assert.match(usesMatch[0], /- script: status\.cjs/, `${name}.md uses block missing status.cjs`);
    assertBootstrapRule(raw, {
      label: `source ${name}.md`,
      isAudit: AUDIT_AGENTS.includes(name),
    });
  }
});

test('all 6 compiled provider agent outputs carry the bootstrap rule and strip uses comments', (t) => {
  assert.equal(AGENT_PROVIDERS.length, 6, 'expected 6 providers declaring agents');
  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-bootstrap-'));
  t.after(() => fs.rmSync(tmpBase, { recursive: true, force: true }));

  const builtMap = redirectedMap(path.join(tmpBase, 'out'));
  buildAgents(builtMap);

  const builtProviders = Object.entries(builtMap.providers)
    .filter(([, p]) => Boolean(p.agents))
    .map(([key, p]) => ({ key, ...p }));

  for (const provider of builtProviders) {
    for (const name of TARGET_AGENTS) {
      const outPath = compiledAgentPath(provider, name);
      assert.equal(fs.existsSync(outPath), true, `missing compiled agent ${outPath}`);
      const content = fs.readFileSync(outPath, 'utf8');
      assert.doesNotMatch(content, /<!--\s*uses:/, `${provider.key}/${name} leaked HTML uses comment`);
      assertBootstrapRule(content, {
        label: `${provider.key}/${name}`,
        isAudit: AUDIT_AGENTS.includes(name),
      });
    }
  }

  // When a local build tree is present on disk, verify its 6 provider outputs too.
  if (fs.existsSync(path.join(ROOT, 'framwork', '.claude', 'agents'))) {
    for (const provider of AGENT_PROVIDERS) {
      for (const name of TARGET_AGENTS) {
        const diskPath = compiledAgentPath(provider, name);
        assert.equal(fs.existsSync(diskPath), true, `missing disk compiled agent ${diskPath}`);
        const content = fs.readFileSync(diskPath, 'utf8');
        assertBootstrapRule(content, {
          label: `disk ${provider.key}/${name}`,
          isAudit: AUDIT_AGENTS.includes(name),
        });
      }
    }
  }
});

test('add-build STEP 1 directs the main thread to Read any READ_FIRST= domain skill paths from status.cjs', () => {
  const buildMd = fs.readFileSync(path.join(CODEADD, 'commands', 'add-build.md'), 'utf8');
  const step1 = buildMd.split('## STEP add-build.context:')[1].split('## STEP add-build.branch:')[0];
  assert.match(step1, /READ_FIRST=/, 'STEP add-build.context must instruct reading READ_FIRST= paths');
});
