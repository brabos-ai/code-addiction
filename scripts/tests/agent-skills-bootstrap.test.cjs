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

function stripFrontmatter(content) {
  const m = /^---\n[\s\S]*?\n---\n*/.exec(content);
  return m ? content.slice(m[0].length) : content;
}

function assertBootstrapRule(content, { label, isAudit }) {
  const body = stripFrontmatter(content);
  const firstHeading = /^## .+$/m.exec(body);
  assert.ok(firstHeading, `${label}: expected at least one H2 heading`);
  assert.match(
    firstHeading[0],
    /^## Domain Skills Bootstrap/,
    `${label}: Domain Skills Bootstrap must be the first H2 section right after frontmatter/opening line (got "${firstHeading[0]}")`,
  );
  assert.match(
    firstHeading[0],
    /FIRST ACTION BEFORE ANY OTHER TOOL CALL/i,
    `${label}: heading must state first action before any other tool call`,
  );
  assert.match(
    content,
    /every `?MODE`? and every area[^\n]*backend[^\n]*database[^\n]*tests[^\n]*fix waves[^\n]*scoped re-review[^\n]*OWASP/i,
    `${label}: must explicitly apply in every MODE and every area`,
  );
  assert.match(
    content,
    /do not widen scope[\s\S]*return inline only[\s\S]*read-only[\s\S]*(never|do not) exempt/i,
    `${label}: must state prompt scope limits never exempt bootstrap`,
  );
  assert.match(
    content,
    /node \.codeadd\/scripts\/feature-skills\.cjs/,
    `${label}: must call node .codeadd/scripts/feature-skills.cjs`,
  );
  assert.match(
    content,
    /very first action before reading code or running any other tool/i,
    `${label}: must require feature-skills.cjs as the very first action before any other tool`,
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
  assert.match(
    content,
    /`?READ_FIRST=`?[\s\S]*`Read`[\s\S]*every[\s\S]*READ_FIRST=[\s\S]*unrelated[\s\S]*apply[\s\S]*concerns/i,
    `${label}: must require Reading every READ_FIRST= path with Read tool even when unrelated`,
  );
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

test('add-build dispatch templates remind dispatched agents to run Domain Skills Bootstrap first', () => {
  const buildMd = fs.readFileSync(path.join(CODEADD, 'commands', 'add-build.md'), 'utf8');
  const universal = buildMd.split('#### STEP add-build.universal-subagent-prompt')[1].split('### DEVELOPMENT MODE')[0];
  assert.match(universal, /Domain Skills Bootstrap/i, 'universal-subagent-prompt must remind agent to run Domain Skills Bootstrap first');

  const validator = buildMd.split('### STEP add-build.validator-subagent-prompt')[1].split('### STEP add-build.merge-ticks')[0];
  assert.match(validator, /Domain Skills Bootstrap/i, 'validator-subagent-prompt must remind agent to run Domain Skills Bootstrap first');

  const reReview = buildMd.split('### STEP add-build.re-review')[1].split('### STEP add-build.resolution')[0];
  assert.match(reReview, /Domain Skills Bootstrap/i, 'STEP add-build.re-review must remind agent to run Domain Skills Bootstrap first');

  const fixDispatch = fs.readFileSync(
    path.join(CODEADD, 'skills', 'add--subagent-driven-development', 'references', 'add-build-fix-dispatch.md'),
    'utf8',
  );
  assert.match(fixDispatch, /Domain Skills Bootstrap/i, 'add-build-fix-dispatch must remind @fix-agent to run Domain Skills Bootstrap first');

  const tddBuild = fs.readFileSync(
    path.join(CODEADD, 'fragments', 'tdd-pipeline', 'add-build.md'),
    'utf8',
  );
  assert.match(tddBuild, /Domain Skills Bootstrap/i, 'tdd-pipeline/add-build must remind @test-agent to run Domain Skills Bootstrap first');
});
