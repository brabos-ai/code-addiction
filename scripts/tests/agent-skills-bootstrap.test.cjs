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
const { readMap, buildAgents, buildCommands, buildSkills } = require(path.join(ROOT, 'scripts', 'build.js'));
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

const ALL_PROVIDERS = Object.entries(MAP.providers)
  .map(([key, p]) => ({ key, ...p }));

function compiledAgentPath(provider, name) {
  const root = path.join(ROOT, provider.agentsDir || provider.dir);
  return path.join(root, provider.agents.replace('{name}', name));
}

function compiledCommandPath(provider, name) {
  const root = path.join(ROOT, provider.commandsDir || provider.dir);
  return path.join(root, provider.commands.replace('{name}', name));
}

function compiledSkillRefPath(provider, skillName, relPath) {
  const root = path.join(ROOT, provider.dir);
  const skillMd = path.join(root, provider.skills.replace('{name}', skillName));
  return path.join(path.dirname(skillMd), relPath);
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
    /very first action before reading code or running any other tool[\s\S]*not needed[\s\S]*optional[\s\S]*not for (?:this|your) area[\s\S]*skip/i,
    `${label}: step 2 must run feature-skills.cjs first even if dispatch prompt says not needed/optional/not for this area/skip`,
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
    /`?READ_FIRST=`?[\s\S]*=== END <path> \(<N> lines\) ===[\s\S]*=== END DOMAIN SKILLS \(<k> files\) ===[\s\S]*`Read`[\s\S]*every[\s\S]*READ_FIRST=[\s\S]*unrelated[\s\S]*apply[\s\S]*concerns/i,
    `${label}: step 3 must allow complete --inline bodies with per-file END markers or Reading every READ_FIRST= path in full`,
  );
  assert.match(
    content,
    /Last resort:[\s\S]*feature-skills\.cjs[\s\S]*exits non-zero[\s\S]*status\.cjs[\s\S]*Read[\s\S]*DOMAIN_SKILL=\.\.\. \| Read first:[\s\S]*Never start work after a failed bootstrap/i,
    `${label}: step 4 must define last-resort fallback to status.cjs or Reading DOMAIN_SKILL paths`,
  );
  assert.match(
    content,
    /`?READ_FIRST=`?[\s\S]*in full[\s\S]*no\s+`?limit`?\s*\/\s*`?offset`?/i,
    `${label}: step 3 must require reading each READ_FIRST= file in full (no limit/offset)`,
  );
  assert.match(
    content,
    /dispatch prompt[\s\S]*optional[\s\S]*not for (?:this|your) area[\s\S]*(?:does not|never) exempt/i,
    `${label}: step 3 must state a dispatch prompt saying optional or not for this area does not exempt the read`,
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

const MANDATED_BOOTSTRAP_LINE =
  'Run Domain Skills Bootstrap first: node .codeadd/scripts/feature-skills.cjs --inline "<feature docs dir>"';
const MANDATED_BOOTSTRAP_RE =
  /Run Domain Skills Bootstrap first: node \.codeadd\/scripts\/feature-skills\.cjs --inline "<feature docs dir>"/;

function assertAllDispatchLines(text, label) {
  const lines = text.split('\n').filter((line) => /\bDISPATCH AGENTS?:/.test(line));
  assert.ok(lines.length > 0, `${label}: expected at least one DISPATCH AGENT line`);
  for (const line of lines) {
    assert.match(
      line,
      /\(first prompt line: run Domain Skills Bootstrap first\)/,
      `${label}: DISPATCH AGENT line missing bootstrap first-line reminder: ${line}`,
    );
    if (/start (?:each )?prompt with/i.test(line)) {
      assert.ok(
        line.includes(MANDATED_BOOTSTRAP_LINE),
        `${label}: DISPATCH AGENT line must mandate path-bearing bootstrap command: ${line}`,
      );
    }
  }
}

function assertNoWaiverNearDomainSkill(text, label) {
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    if (!/DOMAIN_SKILL/.test(lines[i])) continue;
    // Only rule lines (which list forbidden phrases in quotes) mention those phrases;
    // prompt templates using DOMAIN_SKILL must never qualify it.
    if (/never qualify|no qualifier|never waive|HINT=/.test(lines[i])) continue;
    assert.doesNotMatch(
      lines[i],
      /\b(only if relevant|not needed|skim)\b/i,
      `${label}:${i + 1}: unexpected qualifier near DOMAIN_SKILL: ${lines[i]}`,
    );
  }
}

function assertAddBuildContracts(buildMd, devModeMd, label) {
  assertAllDispatchLines(buildMd, `${label} add-build`);
  assertAllDispatchLines(devModeMd, `${label} add-build-development-mode`);
  assertNoWaiverNearDomainSkill(buildMd, `${label} add-build`);

  const step1 = buildMd.split('## STEP add-build.context:')[1]?.split('## STEP add-build.branch:')[0] || '';
  assert.match(step1, /Never filter `status\.cjs` or `build-setup\.cjs`/);
  assert.match(step1, /=== END <path> \(<N> lines\) ===[\s\S]*`Read` that path in full/);

  const universal = buildMd.split('#### STEP add-build.universal-subagent-prompt')[1]?.split('### DEVELOPMENT MODE')[0] || '';
  assert.ok(
    universal.includes(`\`\`\`\n${MANDATED_BOOTSTRAP_LINE}\nYou are implementing`),
    `${label}: universal-subagent-prompt must start with path-bearing bootstrap line`,
  );

  const validatorSection = buildMd.split('### STEP add-build.validator-subagent-prompt')[1]?.split('### STEP add-build.merge-ticks')[0] || '';
  assert.ok(
    validatorSection.includes(`\`\`\`\n${MANDATED_BOOTSTRAP_LINE}\nYou are the \${AREA} VALIDATOR`),
    `${label}: validator-subagent-prompt must start with path-bearing bootstrap line`,
  );

  const loadDocsSection = buildMd.split('## STEP add-build.load-docs:')[1]?.split('## STEP add-build.wiki:')[0] || '';
  const domainSkillsLine = /- \*\*Domain Skills \(`FEATURE_SKILLS`\):\*\*[^\n]*/.exec(loadDocsSection);
  assert.ok(domainSkillsLine, `${label}: missing Domain Skills coordinator rule in STEP add-build.load-docs`);
  assert.match(
    domainSkillsLine[0],
    /feature-skills\.cjs --inline/,
    `${label}: Domain Skills fallback rule must call feature-skills.cjs --inline`,
  );
  assert.match(
    domainSkillsLine[0],
    new RegExp(`${MANDATED_BOOTSTRAP_RE.source}[\\s\\S]*copy the \`?DOMAIN_SKILL\`? line verbatim`, 'i'),
    `${label}: Domain Skills rule must require path-bearing first line and copying DOMAIN_SKILL line verbatim`,
  );
  assert.match(
    domainSkillsLine[0],
    /TDD red[\s\S]*scoped\/backend-only re-reviews/i,
    `${label}: Domain Skills rule must explicitly cover TDD red tests and scoped/backend-only re-reviews`,
  );
  assert.match(
    domainSkillsLine[0],
    /never qualify\/waive[\s\S]*only if relevant[\s\S]*skim[\s\S]*not needed[\s\S]*optional[\s\S]*skip[\s\S]*not for <area>/i,
    `${label}: Domain Skills rule must forbid qualifying or waiving DOMAIN_SKILL`,
  );
  assert.match(
    domainSkillsLine[0],
    /relevance is the agent's call after reading/i,
    `${label}: Domain Skills rule must state relevance is the agent's call after reading`,
  );
  assert.match(
    loadDocsSection,
    /`READ_FIRST=` lines sit at the top; for each `READ_FIRST=` path, main thread must have seen its own `=== END <path> \(<N> lines\) ===` in an unfiltered result, else `Read` that path in full before implementing or first dispatch/,
    `${label}: add-build must include the per-file END marker guard next to Domain Skills rule`,
  );
}

function assertAddReviewContracts(reviewMd, label) {
  assertAllDispatchLines(reviewMd, `${label} add-review`);
  assertNoWaiverNearDomainSkill(reviewMd, `${label} add-review`);

  const detect = reviewMd.split('### STEP add-review.detect-current-feature')[1]?.split('### STEP add-review.baseline')[0] || '';
  assert.match(detect, /Never filter `status\.cjs`/);
  assert.match(detect, /=== END <path> \(<N> lines\) ===[\s\S]*`Read` that path in full/);

  const baseline = reviewMd.split('### STEP add-review.baseline')[1]?.split('### STEP add-review.load-project-architecture')[0] || '';
  assert.match(
    baseline,
    /feature-skills\.cjs --inline/,
    `${label}: add-review step 4e must use feature-skills.cjs --inline`,
  );
  assert.match(
    baseline,
    new RegExp(`Start EVERY reviewer prompt[\\s\\S]*${MANDATED_BOOTSTRAP_RE.source}[\\s\\S]*copy the \`?DOMAIN_SKILL\`? line verbatim with no qualifier[\\s\\S]*only if relevant[\\s\\S]*skim[\\s\\S]*not needed[\\s\\S]*never waive`, 'i'),
    `${label}: add-review step 4e must require path-bearing bootstrap line and verbatim DOMAIN_SKILL copy with no qualifier`,
  );
  assert.match(
    baseline,
    /`READ_FIRST=` lines sit at the top; for each `READ_FIRST=` path, main thread must have seen its own `=== END <path> \(<N> lines\) ===` in an unfiltered result, else `Read` that path in full before first dispatch/,
    `${label}: add-review step 4e must include the per-file END marker guard`,
  );

  for (const reviewer of ['Frontend Review', 'Backend Review', 'OWASP Focus']) {
    const block = reviewMd.split(`### DISPATCH AGENT: @reviewer-agent — ${reviewer}`)[1]?.split('\n---\n')[0] || '';
    assert.ok(
      block.includes(`prompt: |\n  ${MANDATED_BOOTSTRAP_LINE}\n`),
      `${label}: ${reviewer} prompt template must start with path-bearing bootstrap line`,
    );
  }
}

test('add-build and add-review dispatch/main-thread Domain Skills rules and all DISPATCH AGENT lines hold in source and all 6 provider outputs', (t) => {
  const srcBuild = fs.readFileSync(path.join(CODEADD, 'commands', 'add-build.md'), 'utf8');
  const srcReview = fs.readFileSync(path.join(CODEADD, 'commands', 'add-review.md'), 'utf8');
  const srcDevMode = fs.readFileSync(
    path.join(CODEADD, 'skills', 'add--subagent-driven-development', 'references', 'add-build-development-mode.md'),
    'utf8',
  );
  const srcFixDispatch = fs.readFileSync(
    path.join(CODEADD, 'skills', 'add--subagent-driven-development', 'references', 'add-build-fix-dispatch.md'),
    'utf8',
  );
  const srcEpicClose = fs.readFileSync(
    path.join(CODEADD, 'skills', 'add--subagent-driven-development', 'references', 'add-build-epic-close.md'),
    'utf8',
  );
  const srcReviewDisc = fs.readFileSync(
    path.join(CODEADD, 'skills', 'add--review-discipline', 'SKILL.md'),
    'utf8',
  );
  const srcTddBuild = fs.readFileSync(
    path.join(CODEADD, 'fragments', 'tdd-pipeline', 'add-build.md'),
    'utf8',
  );
  const srcQaBuild = fs.readFileSync(
    path.join(CODEADD, 'fragments', 'qa-pipeline', 'add-build.md'),
    'utf8',
  );
  const srcQaReview = fs.readFileSync(
    path.join(CODEADD, 'fragments', 'qa-pipeline', 'add-review.md'),
    'utf8',
  );

  assertAddBuildContracts(srcBuild, srcDevMode, 'source');
  assertAddReviewContracts(srcReview, 'source');
  assertAllDispatchLines(srcFixDispatch, 'source add-build-fix-dispatch');
  assertAllDispatchLines(srcEpicClose, 'source add-build-epic-close');
  assertAllDispatchLines(srcReviewDisc, 'source add--review-discipline');
  assertAllDispatchLines(srcTddBuild, 'source fragments/tdd-pipeline/add-build');
  assertAllDispatchLines(srcQaBuild, 'source fragments/qa-pipeline/add-build');
  assertAllDispatchLines(srcQaReview, 'source fragments/qa-pipeline/add-review');

  assert.equal(ALL_PROVIDERS.length, 6, 'expected 6 providers');
  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'build-bootstrap-'));
  t.after(() => fs.rmSync(tmpBase, { recursive: true, force: true }));

  const builtMap = redirectedMap(path.join(tmpBase, 'out'));
  buildCommands(builtMap);
  buildSkills(builtMap);

  const builtProviders = Object.entries(builtMap.providers).map(([key, p]) => ({ key, ...p }));
  for (const provider of builtProviders) {
    const buildOut = fs.readFileSync(compiledCommandPath(provider, 'add-build'), 'utf8');
    const reviewOut = fs.readFileSync(compiledCommandPath(provider, 'add-review'), 'utf8');
    const devModeOut = fs.readFileSync(
      compiledSkillRefPath(provider, 'add--subagent-driven-development', path.join('references', 'add-build-development-mode.md')),
      'utf8',
    );
    const fixDispatchOut = fs.readFileSync(
      compiledSkillRefPath(provider, 'add--subagent-driven-development', path.join('references', 'add-build-fix-dispatch.md')),
      'utf8',
    );
    const epicCloseOut = fs.readFileSync(
      compiledSkillRefPath(provider, 'add--subagent-driven-development', path.join('references', 'add-build-epic-close.md')),
      'utf8',
    );
    const reviewDiscOut = fs.readFileSync(
      path.join(ROOT, provider.dir, provider.skills.replace('{name}', 'add--review-discipline')),
      'utf8',
    );
    assertAddBuildContracts(buildOut, devModeOut, provider.key);
    assertAddReviewContracts(reviewOut, provider.key);
    assertAllDispatchLines(fixDispatchOut, `${provider.key} add-build-fix-dispatch`);
    assertAllDispatchLines(epicCloseOut, `${provider.key} add-build-epic-close`);
    assertAllDispatchLines(reviewDiscOut, `${provider.key} add--review-discipline`);
  }

  if (fs.existsSync(path.join(ROOT, 'framwork', '.claude', 'commands', 'add-build.md'))) {
    for (const provider of ALL_PROVIDERS) {
      const buildDisk = fs.readFileSync(compiledCommandPath(provider, 'add-build'), 'utf8');
      const reviewDisk = fs.readFileSync(compiledCommandPath(provider, 'add-review'), 'utf8');
      const devModeDisk = fs.readFileSync(
        compiledSkillRefPath(provider, 'add--subagent-driven-development', path.join('references', 'add-build-development-mode.md')),
        'utf8',
      );
      const fixDispatchDisk = fs.readFileSync(
        compiledSkillRefPath(provider, 'add--subagent-driven-development', path.join('references', 'add-build-fix-dispatch.md')),
        'utf8',
      );
      const epicCloseDisk = fs.readFileSync(
        compiledSkillRefPath(provider, 'add--subagent-driven-development', path.join('references', 'add-build-epic-close.md')),
        'utf8',
      );
      const reviewDiscDisk = fs.readFileSync(
        path.join(ROOT, provider.dir, provider.skills.replace('{name}', 'add--review-discipline')),
        'utf8',
      );
      assertAddBuildContracts(buildDisk, devModeDisk, `disk ${provider.key}`);
      assertAddReviewContracts(reviewDisk, `disk ${provider.key}`);
      assertAllDispatchLines(fixDispatchDisk, `disk ${provider.key} add-build-fix-dispatch`);
      assertAllDispatchLines(epicCloseDisk, `disk ${provider.key} add-build-epic-close`);
      assertAllDispatchLines(reviewDiscDisk, `disk ${provider.key} add--review-discipline`);
    }
  }
});
