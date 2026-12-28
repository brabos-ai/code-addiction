'use strict';
// feature-skills.cjs: generic `- Skills:` resolver and --check gate across 6 providers.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const CODEADD = path.resolve(__dirname, '..', '..', 'framwork', '.codeadd');
const SCRIPT = path.join(CODEADD, 'scripts', 'feature-skills.cjs');

const SAMPLE_SKILL_MD = `---
name: sample-domain
description: Sample generic domain skill
---

# Sample Domain Skill

## Dedicated \`design.md\` Block

\`\`\`markdown
## Domain Structure & Copy (preset: <name>)

### Details
- Goal: ...
\`\`\`

## Review & Audit Rubric

1. **Above-the-Fold Clarity:** Clear value prop and primary CTA.
2. **Message & Preset Fidelity:** Matches preset section sequence.
3. **Integrity Gate:** Verifiable claims only.
4. **Accessibility & Contrast:** WCAG AA compliance.
`;

function sandbox(t, { project = {}, home = {}, providers = ['claude'] } = {}) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'feature-skills-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dirs = { project: path.join(root, 'project'), home: path.join(root, 'home') };
  const put = (base, files) => {
    fs.mkdirSync(base, { recursive: true });
    for (const [rel, text] of Object.entries(files)) {
      const full = path.join(base, rel);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, text);
    }
  };
  put(dirs.project, { '.codeadd/manifest.json': JSON.stringify({ providers }), ...project });
  put(dirs.home, home);
  return dirs;
}

function run(box, args, { cwd = box.project, expectStatus = 0 } = {}) {
  const env = { ...process.env, HOME: box.home, USERPROFILE: box.home };
  const r = spawnSync(process.execPath, [SCRIPT, ...args], { cwd, env, encoding: 'utf8' });
  assert.equal(r.status, expectStatus, `stdout:\n${r.stdout}\nstderr:\n${r.stderr}`);
  return r;
}

function parseOutput(stdout) {
  const lines = stdout.trim().split('\n').filter(Boolean);
  const meta = {};
  const blocks = {};
  let current = null;
  for (const line of lines) {
    const sec = /^\[(.+)\]$/.exec(line)?.[1];
    if (sec) {
      current = sec;
      blocks[current] = [];
      continue;
    }
    if (current) {
      blocks[current].push(line);
      continue;
    }
    const eq = line.indexOf('=');
    if (eq !== -1) {
      const k = line.slice(0, eq);
      const v = line.slice(eq + 1);
      if (k in meta) {
        meta[k] = Array.isArray(meta[k]) ? [...meta[k], v] : [meta[k], v];
      } else {
        meta[k] = v;
      }
    }
  }
  return { meta, blocks, raw: stdout };
}

test('parses single, multiple, comma/semicolon, bare/backticked Skills: and ignores fenced code and none', (t) => {
  const about = [
    '# Feature',
    '',
    '```markdown',
    '- Skills: `ignored-inside-fence` (preset: `bad`)',
    '```',
    '',
    '## Context',
    '- Skills: `alpha-skill` (preset: `launch-kit`), beta-skill; `gamma-skill` (ref: `guide`)',
    '- Skills: none',
    '- Skills: -',
    '- Skills: `delta-skill`',
    '',
  ].join('\n');

  const box = sandbox(t, {
    project: {
      '.codeadd/docs/features/0001F-demo/about.md': about,
      '.claude/skills/alpha-skill/SKILL.md': SAMPLE_SKILL_MD,
      '.claude/skills/alpha-skill/references/presets/launch-kit.md': '# Launch Kit\n',
      '.claude/skills/beta-skill/SKILL.md': '# Beta\n',
      '.claude/skills/gamma-skill/SKILL.md': '# Gamma\n',
      '.claude/skills/gamma-skill/references/guide.md': '# Guide\n',
      '.claude/skills/delta-skill/SKILL.md': '# Delta\n',
    },
  });

  const out = parseOutput(run(box, ['.codeadd/docs/features/0001F-demo/about.md']).stdout);
  assert.equal(
    out.meta.FEATURE_SKILLS,
    'alpha-skill(preset:launch-kit),beta-skill,gamma-skill(ref:guide),delta-skill',
  );
  assert.deepEqual(out.meta.READ_FIRST, [
    '.claude/skills/alpha-skill/SKILL.md',
    '.claude/skills/alpha-skill/references/presets/launch-kit.md',
    '.claude/skills/beta-skill/SKILL.md',
    '.claude/skills/gamma-skill/SKILL.md',
    '.claude/skills/gamma-skill/references/guide.md',
    '.claude/skills/delta-skill/SKILL.md',
  ]);
  assert.equal(out.meta.SKILL_NOTICE, undefined);
});

test('resolves across all 6 provider roots and $HOME fallback with project and manifest priority', (t) => {
  const projectRoots = [
    ['claude', '.claude'],
    ['codex', '.agents'],
    ['antigrav', '.agents'],
    ['cursor', '.cursor'],
    ['opencode', '.opencode'],
    ['zcode', '.zcode'],
  ];
  for (const [provider, rootDir] of projectRoots) {
    const box = sandbox(t, {
      providers: [provider],
      project: {
        '.codeadd/docs/features/0001F-p/about.md': '- Skills: `alpha-skill`\n',
        [`${rootDir}/skills/alpha-skill/SKILL.md`]: SAMPLE_SKILL_MD,
      },
    });
    const out = parseOutput(run(box, ['.codeadd/docs/features/0001F-p']).stdout);
    assert.equal(out.meta.READ_FIRST, `${rootDir}/skills/alpha-skill/SKILL.md`, provider);
  }

  const homeRoots = [
    '.claude',
    '.agents',
    '.cursor',
    '.config/opencode',
    '.zcode',
  ];
  for (const homeRoot of homeRoots) {
    const box = sandbox(t, {
      project: {
        '.codeadd/docs/features/0001F-h/about.md': '- Skills: `alpha-skill`\n',
      },
      home: {
        [`${homeRoot}/skills/alpha-skill/SKILL.md`]: SAMPLE_SKILL_MD,
      },
    });
    const out = parseOutput(run(box, ['.codeadd/docs/features/0001F-h/about.md']).stdout);
    const expected = path.join(box.home, homeRoot, 'skills', 'alpha-skill', 'SKILL.md').replace(/\\/g, '/');
    assert.equal(out.meta.READ_FIRST, expected, homeRoot);
  }

  // Project overrides $HOME, and manifest.json provider order prioritizes matching root
  const prioBox = sandbox(t, {
    providers: ['cursor', 'claude'],
    home: {
      '.claude/skills/alpha-skill/SKILL.md': '# Home\n',
    },
    project: {
      '.codeadd/docs/features/0001F-prio/about.md': '- Skills: `alpha-skill`\n',
      '.claude/skills/alpha-skill/SKILL.md': '# Claude\n',
      '.cursor/skills/alpha-skill/SKILL.md': '# Cursor\n',
    },
  });
  const prioOut = parseOutput(run(prioBox, ['.codeadd/docs/features/0001F-prio/about.md']).stdout);
  assert.equal(prioOut.meta.READ_FIRST, '.cursor/skills/alpha-skill/SKILL.md');
});

test('resolves preset via SKILL.md markdown link and fallback dirs, rejects .. escape, emits exact [prompt] and [audit]', (t) => {
  const linkedSkill = `# Linked Skill\n\nSee [Custom Preset](custom/my-preset.md).\n\n## Review & Audit Rubric\n\n1. **First Check:** A\n2. **Second Check:** B\n`;
  const box = sandbox(t, {
    project: {
      '.codeadd/docs/features/0001F-link/about.md': '- Skills: `linked-skill` (preset: `my-preset`), `sample-domain` (preset: `infoproduct-launch`)\n',
      '.claude/skills/linked-skill/SKILL.md': linkedSkill,
      '.claude/skills/linked-skill/custom/my-preset.md': '# My Preset\n',
      '.claude/skills/sample-domain/SKILL.md': SAMPLE_SKILL_MD,
      '.claude/skills/sample-domain/references/presets/infoproduct-launch.md': '# Infoproduct\n',
    },
  });

  const out = parseOutput(run(box, ['.codeadd/docs/features/0001F-link/about.md']).stdout);
  assert.deepEqual(out.meta.READ_FIRST, [
    '.claude/skills/linked-skill/SKILL.md',
    '.claude/skills/linked-skill/custom/my-preset.md',
    '.claude/skills/sample-domain/SKILL.md',
    '.claude/skills/sample-domain/references/presets/infoproduct-launch.md',
  ]);
  assert.deepEqual(out.meta.SKILL_RUBRIC, [
    'linked-skill:Review & Audit Rubric',
    'sample-domain:Review & Audit Rubric',
  ]);
  assert.equal(
    out.meta.SKILL_DESIGN_BLOCK,
    'sample-domain:## Domain Structure & Copy (preset: infoproduct-launch)',
  );
  assert.equal(
    out.blocks.prompt[1],
    'DOMAIN_SKILL=sample-domain (preset: infoproduct-launch) | Read first: .claude/skills/sample-domain/SKILL.md, .claude/skills/sample-domain/references/presets/infoproduct-launch.md',
  );
  assert.equal(
    out.blocks.audit[1],
    'DOMAIN_SKILL=sample-domain (preset: infoproduct-launch) | Read first: .claude/skills/sample-domain/SKILL.md, .claude/skills/sample-domain/references/presets/infoproduct-launch.md | Audit rubric: apply "Review & Audit Rubric" IN ADDITION to the default rubric; emit "## Domain Skill Rubric: sample-domain (preset: infoproduct-launch)" citing checked items and report violations as findings',
  );

  // Reject .. escape in link or preset name
  const escapeBox = sandbox(t, {
    project: {
      '.codeadd/docs/features/0001F-esc/about.md': '- Skills: `esc-skill` (preset: `../../secret`)\n',
      '.claude/skills/esc-skill/SKILL.md': '# Esc\n[bad](../../secret.md)\n',
      '.claude/secret.md': '# Secret\n',
    },
  });
  const escOut = parseOutput(run(escapeBox, ['.codeadd/docs/features/0001F-esc/about.md']).stdout);
  assert.equal(escOut.meta.READ_FIRST, '.claude/skills/esc-skill/SKILL.md');
  assert.match(escOut.meta.SKILL_NOTICE, /^Note:/);
});

test('missing skill emits exact SKILL_NOTICE, FEATURE_SKILLS=none, and exit 0', (t) => {
  const box = sandbox(t, {
    project: {
      '.codeadd/docs/features/0001F-miss/about.md': '- Skills: `ghost-skill` (preset: `nope`)\n',
    },
  });
  const out = parseOutput(run(box, ['.codeadd/docs/features/0001F-miss/about.md']).stdout);
  assert.equal(out.meta.FEATURE_SKILLS, 'none');
  assert.equal(out.meta.READ_FIRST, 'none');
  assert.equal(
    out.meta.SKILL_NOTICE,
    'Note: domain skill ghost-skill listed in about.md is not installed — continuing without it',
  );
  assert.deepEqual(out.blocks.prompt, ['(no domain skills)']);
  assert.deepEqual(out.blocks.audit, ['(no domain skills)']);
});

test('no - Skills: prints none and --check skips with exit 0', (t) => {
  const box = sandbox(t, {
    project: {
      '.codeadd/docs/features/0001F-plain/about.md': '# Plain API\n\n## TL;DR\nNo skills.\n',
    },
  });
  const out = parseOutput(run(box, ['.codeadd/docs/features/0001F-plain']).stdout);
  assert.equal(out.meta.FEATURE_SKILLS, 'none');
  assert.equal(out.meta.READ_FIRST, 'none');
  assert.deepEqual(out.blocks.prompt, ['(no domain skills)']);
  assert.deepEqual(out.blocks.audit, ['(no domain skills)']);

  const chk = run(box, ['--check', 'design', '.codeadd/docs/features/0001F-plain']);
  assert.match(chk.stdout, /^SKILLS_CHECK=skip$/m);
});

test('resolves SFxx subfeature directory with fallback to feature about.md', (t) => {
  const box = sandbox(t, {
    project: {
      '.codeadd/docs/features/0001F-epic/about.md': '- Skills: `parent-skill`\n',
      '.codeadd/docs/features/0001F-epic/subfeatures/SF01-hero/about.md': '- Skills: `sf-skill`\n',
      '.claude/skills/parent-skill/SKILL.md': '# Parent\n',
      '.claude/skills/sf-skill/SKILL.md': '# SF\n',
    },
  });
  const sf01 = parseOutput(run(box, ['.codeadd/docs/features/0001F-epic', 'SF01']).stdout);
  assert.equal(sf01.meta.FEATURE_SKILLS, 'sf-skill');
  const sf02 = parseOutput(run(box, ['.codeadd/docs/features/0001F-epic', 'SF02']).stdout);
  assert.equal(sf02.meta.FEATURE_SKILLS, 'parent-skill');
});

test('MINOR-1: <epic> SFxx falls back to parent epic about.md when SF about.md exists without Skills:', (t) => {
  const dir = '.codeadd/docs/features/0008F-epic';
  const box = sandbox(t, {
    project: {
      [`${dir}/about.md`]: '- Skills: `parent-skill` (preset: `vsl`)\n',
      [`${dir}/subfeatures/SF01-hero/about.md`]: '# SF01 Hero\n\n## TL;DR\nNo skills declared at SF level.\n',
      [`${dir}/subfeatures/SF02-custom/about.md`]: '- Skills: `sf-skill`\n',
      '.claude/skills/parent-skill/SKILL.md': SAMPLE_SKILL_MD,
      '.claude/skills/parent-skill/references/presets/vsl.md': '# VSL\n',
      '.claude/skills/sf-skill/SKILL.md': '# SF\n',
    },
  });

  // SF01 exists without Skills: -> resolves from parent epic about.md
  const sf01 = parseOutput(run(box, [dir, 'SF01']).stdout);
  assert.equal(sf01.meta.FEATURE_SKILLS, 'parent-skill(preset:vsl)');
  assert.deepEqual(sf01.meta.READ_FIRST, [
    '.claude/skills/parent-skill/SKILL.md',
    '.claude/skills/parent-skill/references/presets/vsl.md',
  ]);

  // SF02 has its own Skills: -> keeps SF-level skill without pulling parent
  const sf02 = parseOutput(run(box, [dir, 'SF02']).stdout);
  assert.equal(sf02.meta.FEATURE_SKILLS, 'sf-skill');
  assert.equal(sf02.meta.READ_FIRST, '.claude/skills/sf-skill/SKILL.md');

  // Epic + SF with no Skills anywhere -> FEATURE_SKILLS=none
  const plainBox = sandbox(t, {
    project: {
      [`${dir}/about.md`]: '# Plain Epic\n',
      [`${dir}/subfeatures/SF01-plain/about.md`]: '# Plain SF\n',
    },
  });
  const plainOut = parseOutput(run(plainBox, [dir, 'SF01']).stdout);
  assert.equal(plainOut.meta.FEATURE_SKILLS, 'none');
  assert.equal(plainOut.meta.READ_FIRST, 'none');
});

test('--check design enforces design-review.md rubric and design.md block + Design Review trail', (t) => {
  const dir = '.codeadd/docs/features/0001F-lp';
  const baseFiles = {
    [`${dir}/about.md`]: '- Skills: `sample-domain` (preset: `infoproduct-launch`)\n',
    '.claude/skills/sample-domain/SKILL.md': SAMPLE_SKILL_MD,
    '.claude/skills/sample-domain/references/presets/infoproduct-launch.md': '# Preset\n',
  };

  // Fail when design-review.md / design.md missing
  const missingBox = sandbox(t, { project: baseFiles });
  const rMissing = run(missingBox, ['--check', 'design', dir], { expectStatus: 1 });
  assert.match(rMissing.stdout, /^SKILLS_CHECK=fail$/m);
  assert.match(rMissing.stdout, /^FAIL: sample-domain — /m);

  // Fail when design-review.md omits rubric items and design.md omits block before Design Contract
  const partialBox = sandbox(t, {
    project: {
      ...baseFiles,
      [`${dir}/design-review.md`]: '# Critique\nChecked default items only.\n',
      [`${dir}/design.md`]: '# Design\n\n## Design Contract\n| A | B |\n\n## Design Review\n| Item | Severity | Decision | Rationale |\n',
    },
  });
  const rPartial = run(partialBox, ['--check', 'design', dir], { expectStatus: 1 });
  assert.match(rPartial.stdout, /^SKILLS_CHECK=fail$/m);
  assert.match(rPartial.stdout, /design-review\.md/);
  assert.match(rPartial.stdout, /Domain Structure & Copy/);

  // Pass when all requirements satisfied
  const goodBox = sandbox(t, {
    project: {
      ...baseFiles,
      [`${dir}/design-review.md`]: [
        '# Critique',
        '## Domain Skill Rubric: sample-domain (preset: infoproduct-launch)',
        '- Above-the-Fold Clarity: pass',
        '- Message & Preset Fidelity: pass',
      ].join('\n'),
      [`${dir}/design.md`]: [
        '# Design',
        '',
        '## Domain Structure & Copy (preset: infoproduct-launch)',
        '- Goal: launch',
        '',
        '## Design Contract',
        '| Dimension | Declares | Verified by | Method |',
        '',
        '## Design Review',
        'Applied sample-domain Review & Audit Rubric: Above-the-Fold Clarity, Message & Preset Fidelity.',
      ].join('\n'),
    },
  });
  const rGood = run(goodBox, ['--check', 'design', dir], { expectStatus: 0 });
  assert.match(rGood.stdout, /^SKILLS_CHECK=pass$/m);
});

test('--check plan checks design.md (if present), design-review.md (if on disk), plan.md mention, and skips uninstalled', (t) => {
  const dir = '.codeadd/docs/features/0001F-lp';
  const baseFiles = {
    [`${dir}/about.md`]: '- Skills: `sample-domain` (preset: `infoproduct-launch`)\n',
    '.claude/skills/sample-domain/SKILL.md': SAMPLE_SKILL_MD,
    '.claude/skills/sample-domain/references/presets/infoproduct-launch.md': '# Preset\n',
  };

  // Fail when plan.md lacks skill/preset and design.md lacks dedicated block
  const badBox = sandbox(t, {
    project: {
      ...baseFiles,
      [`${dir}/design.md`]: '# Design\n\n## Design Contract\n\n## Design Review\nNone.\n',
      [`${dir}/plan.md`]: '# Plan\n\n## Tasks\n- [ ] frontend: build page\n',
    },
  });
  const rBad = run(badBox, ['--check', 'plan', dir], { expectStatus: 1 });
  assert.match(rBad.stdout, /^SKILLS_CHECK=fail$/m);

  // Pass when design.md + plan.md satisfy requirements (even after design-review.md was cleaned up)
  const goodBox = sandbox(t, {
    project: {
      ...baseFiles,
      [`${dir}/design.md`]: [
        '# Design',
        '## Domain Structure & Copy (preset: infoproduct-launch)',
        '## Design Contract',
        '## Design Review',
        'sample-domain: Above-the-Fold Clarity, Integrity Gate checked.',
      ].join('\n'),
      [`${dir}/plan.md`]: '# Plan\nUses sample-domain (preset: infoproduct-launch).\n',
    },
  });
  const rGood = run(goodBox, ['--check', 'plan', dir], { expectStatus: 0 });
  assert.match(rGood.stdout, /^SKILLS_CHECK=pass$/m);

  // Skip when skill is uninstalled
  const skipBox = sandbox(t, {
    project: {
      [`${dir}/about.md`]: '- Skills: `uninstalled-skill`\n',
      [`${dir}/plan.md`]: '# Plan\n',
    },
  });
  const rSkip = run(skipBox, ['--check', 'plan', dir], { expectStatus: 0 });
  assert.match(rSkip.stdout, /^SKILLS_CHECK=skip$/m);
  assert.match(rSkip.stdout, /^SKILL_NOTICE=Note: domain skill uninstalled-skill/m);
});

test('--check review inspects highest review-NNN.md and unions epic subfeatures', (t) => {
  const dir = '.codeadd/docs/features/0001F-epic';
  const baseFiles = {
    [`${dir}/about.md`]: '# Epic\n',
    [`${dir}/subfeatures/SF01-lp/about.md`]: '- Skills: `sample-domain` (preset: `infoproduct-launch`)\n',
    '.claude/skills/sample-domain/SKILL.md': SAMPLE_SKILL_MD,
    '.claude/skills/sample-domain/references/presets/infoproduct-launch.md': '# Preset\n',
    [`${dir}/review-001.md`]: '## Domain Skill Rubric: sample-domain (preset: infoproduct-launch)\nAbove-the-Fold Clarity, Integrity Gate\n',
  };

  // Highest is review-002.md without rubric -> fail
  const badBox = sandbox(t, {
    project: {
      ...baseFiles,
      [`${dir}/review-002.md`]: '# Review 002\nLooks fine.\n',
    },
  });
  const rBad = run(badBox, ['--check', 'review', dir], { expectStatus: 1 });
  assert.match(rBad.stdout, /^SKILLS_CHECK=fail$/m);

  // Highest review-002.md includes rubric coverage -> pass
  const goodBox = sandbox(t, {
    project: {
      ...baseFiles,
      [`${dir}/review-002.md`]: [
        '# Review 002',
        '## Domain Skill Rubric: sample-domain (preset: infoproduct-launch)',
        '- Above-the-Fold Clarity: ok',
        '- Integrity Gate: ok',
      ].join('\n'),
    },
  });
  const rGood = run(goodBox, ['--check', 'review', dir], { expectStatus: 0 });
  assert.match(rGood.stdout, /^SKILLS_CHECK=pass$/m);
});

test('bad CLI args and unreadable paths exit 2 and emit BOOTSTRAP=failed + HINT', (t) => {
  const box = sandbox(t);
  for (const args of [[], ['--inline'], ['/does-not-exist/about.md'], ['9999F']]) {
    const r = run(box, args, { expectStatus: 2 });
    assert.match(r.stdout, /^BOOTSTRAP=failed$/m);
    assert.match(
      r.stdout,
      /^HINT=run node \.codeadd\/scripts\/status\.cjs and use its DIR line; or Read in full every path on the DOMAIN_SKILL=\.\.\. \| Read first: line\.$/m,
    );
  }
  run(box, ['--check', 'unknown-stage', '.'], { expectStatus: 2 });
  run(box, ['--check', 'design'], { expectStatus: 2 });
  run(box, ['--check', 'design', '/does-not-exist'], { expectStatus: 2 });
});

test('MAJOR-1: epic resolve mode and check mode both union subfeature skills (deduped) when epic about.md declares no Skills', (t) => {
  const dir = '.codeadd/docs/features/0003F-epic';
  const box = sandbox(t, {
    project: {
      [`${dir}/about.md`]: '# Epic\n\n- Skills: none\n',
      [`${dir}/subfeatures/SF01-lp/about.md`]: '- Skills: `sample-domain` (preset: `vsl`)\n',
      [`${dir}/subfeatures/SF02-cta/about.md`]: '- Skills: `sample-domain` (preset: `vsl`), `extra-skill`\n',
      [`${dir}/review-001.md`]: [
        '# Review 001',
        '## Domain Skill Rubric: sample-domain (preset: vsl)',
        '- Above-the-Fold Clarity: ok',
        '- Integrity Gate: ok',
        'Applied extra-skill checks.',
      ].join('\n'),
      '.claude/skills/sample-domain/SKILL.md': SAMPLE_SKILL_MD,
      '.claude/skills/sample-domain/references/presets/vsl.md': '# VSL\n',
      '.claude/skills/extra-skill/SKILL.md': '# Extra\n',
    },
  });

  const resolved = parseOutput(run(box, [dir]).stdout);
  assert.equal(resolved.meta.FEATURE_SKILLS, 'sample-domain(preset:vsl),extra-skill');
  assert.deepEqual(resolved.meta.READ_FIRST, [
    '.claude/skills/sample-domain/SKILL.md',
    '.claude/skills/sample-domain/references/presets/vsl.md',
    '.claude/skills/extra-skill/SKILL.md',
  ]);
  assert.equal(resolved.blocks.audit.length, 2);

  const chk = run(box, ['--check', 'review', dir], { expectStatus: 0 });
  assert.match(chk.stdout, /^SKILLS_CHECK=pass$/m);

  // When epic about.md explicitly declares a skill, resolve and check use the same rule (epic about.md only)
  const parentBox = sandbox(t, {
    project: {
      [`${dir}/about.md`]: '- Skills: `extra-skill`\n',
      [`${dir}/subfeatures/SF01-lp/about.md`]: '- Skills: `sample-domain` (preset: `vsl`)\n',
      [`${dir}/review-001.md`]: '# Review 001\nChecked extra-skill.\n',
      '.claude/skills/sample-domain/SKILL.md': SAMPLE_SKILL_MD,
      '.claude/skills/sample-domain/references/presets/vsl.md': '# VSL\n',
      '.claude/skills/extra-skill/SKILL.md': '# Extra\n',
    },
  });
  const pResolved = parseOutput(run(parentBox, [dir]).stdout);
  assert.equal(pResolved.meta.FEATURE_SKILLS, 'extra-skill');
  const pChk = run(parentBox, ['--check', 'review', dir], { expectStatus: 0 });
  assert.match(pChk.stdout, /^SKILLS_CHECK=pass$/m);
});

test('MAJOR-2 & MINOR-1: --check plan allows v1.16.0 design.md without rubric trail and gives actionable FAIL text', (t) => {
  const dir = '.codeadd/docs/features/0004F-v116';
  const base = {
    [`${dir}/about.md`]: '- Skills: `sample-domain` (preset: `infoproduct-launch`)\n',
    '.claude/skills/sample-domain/SKILL.md': SAMPLE_SKILL_MD,
    '.claude/skills/sample-domain/references/presets/infoproduct-launch.md': '# Launch\n',
  };

  // v1.16.0 design.md has dedicated block, table-only ## Design Review without skill name or rubric items
  const legacyBox = sandbox(t, {
    project: {
      ...base,
      [`${dir}/design.md`]: [
        '# Design',
        '',
        '## Domain Structure & Copy (preset: infoproduct-launch)',
        '- Goal: launch',
        '',
        '## Design Contract',
        '| Dimension | Declares | Verified by | Method |',
        '',
        '## Design Review',
        '| Item | Severity | Decision | Rationale |',
        '|---|---|---|---|',
        '| Hero CTA | minor | accepted | Tightened copy |',
      ].join('\n'),
      [`${dir}/plan.md`]: '# Plan\n\nFollows sample-domain guidance.\n',
    },
  });
  const rLegacy = run(legacyBox, ['--check', 'plan', dir], { expectStatus: 0 });
  assert.match(rLegacy.stdout, /^SKILLS_CHECK=pass$/m);

  // Missing mention in plan.md/design.md gives exact line to add (MINOR-1)
  const missBox = sandbox(t, {
    project: {
      ...base,
      [`${dir}/plan.md`]: '# Plan\n\n## Tasks\n- [ ] build\n',
    },
  });
  const rMiss = run(missBox, ['--check', 'plan', dir], { expectStatus: 1 });
  assert.match(rMiss.stdout, /- Domain skill: sample-domain \(preset: infoproduct-launch\)/);
});

test('MINOR-4 & MINOR-5: design stage accepts schema-compliant table-only ## Design Review with design-review.md, and accepts missing design-review.md when design.md carries the trail', (t) => {
  const dir = '.codeadd/docs/features/0005F-design';
  const base = {
    [`${dir}/about.md`]: '- Skills: `sample-domain` (preset: `infoproduct-launch`)\n',
    '.claude/skills/sample-domain/SKILL.md': SAMPLE_SKILL_MD,
    '.claude/skills/sample-domain/references/presets/infoproduct-launch.md': '# Launch\n',
  };

  // MINOR-4: design-review.md has ## Domain Skill Rubric; design.md has dedicated block + table-only ## Design Review without rubric items
  const schemaBox = sandbox(t, {
    project: {
      ...base,
      [`${dir}/design-review.md`]: [
        '# Critique',
        '## Domain Skill Rubric: sample-domain (preset: infoproduct-launch)',
        '- Above-the-Fold Clarity: pass',
        '- Message & Preset Fidelity: pass',
      ].join('\n'),
      [`${dir}/design.md`]: [
        '# Design',
        '',
        '## Domain Structure & Copy (preset: infoproduct-launch)',
        '- Goal: launch',
        '',
        '## Design Contract',
        '| Dimension | Declares | Verified by | Method |',
        '',
        '## Design Review',
        '| Item | Severity | Decision | Rationale |',
        '|---|---|---|---|',
        '| No defects | - | accepted | All checks passed |',
      ].join('\n'),
    },
  });
  const rSchema = run(schemaBox, ['--check', 'design', dir], { expectStatus: 0 });
  assert.match(rSchema.stdout, /^SKILLS_CHECK=pass$/m);

  // MINOR-5: design-review.md missing after temp cleanup, design.md carries ## Domain Skill Rubric or ## Design Review citing skill + items
  const cleanupBox1 = sandbox(t, {
    project: {
      ...base,
      [`${dir}/design.md`]: [
        '# Design',
        '## Domain Structure & Copy (preset: infoproduct-launch)',
        '## Design Contract',
        '## Design Review',
        'sample-domain: Above-the-Fold Clarity, Message & Preset Fidelity checked.',
      ].join('\n'),
    },
  });
  assert.match(run(cleanupBox1, ['--check', 'design', dir], { expectStatus: 0 }).stdout, /^SKILLS_CHECK=pass$/m);

  const cleanupBox2 = sandbox(t, {
    project: {
      ...base,
      [`${dir}/design.md`]: [
        '# Design',
        '## Domain Structure & Copy (preset: infoproduct-launch)',
        '## Domain Skill Rubric: sample-domain (preset: infoproduct-launch)',
        '- Above-the-Fold Clarity: pass',
        '- Integrity Gate: pass',
        '## Design Contract',
        '## Design Review',
        '| Item | Severity | Decision | Rationale |',
      ].join('\n'),
    },
  });
  assert.match(run(cleanupBox2, ['--check', 'design', dir], { expectStatus: 0 }).stdout, /^SKILLS_CHECK=pass$/m);

  // Missing design-review.md AND no rubric trail in design.md still fails
  const noTrailBox = sandbox(t, {
    project: {
      ...base,
      [`${dir}/design.md`]: [
        '# Design',
        '## Domain Structure & Copy (preset: infoproduct-launch)',
        '## Design Contract',
        '## Design Review',
        '| Item | Severity | Decision | Rationale |',
      ].join('\n'),
    },
  });
  assert.match(run(noTrailBox, ['--check', 'design', dir], { expectStatus: 1 }).stdout, /missing design-review\.md/);
});

test('MINOR-3: design stage enforces rubric only for skills with a dedicated block or design/UX rubric; review stage enforces all', (t) => {
  const dir = '.codeadd/docs/features/0006F-backend';
  const backendSkill = [
    '# Backend Security Skill',
    '',
    '## Security Audit Rubric',
    '',
    '1. **Auth Guard:** All endpoints protected.',
    '2. **Input Schema:** Strict validation.',
  ].join('\n');
  const uxSkill = [
    '# UX Polish Skill',
    '',
    '## UX Audit Rubric',
    '',
    '1. **Focus Order:** Logical tab sequence.',
    '2. **Contrast Ratio:** Meets WCAG AA.',
  ].join('\n');

  // Non-design skill should not fail --check design even without design-review.md rubric trail
  const beBox = sandbox(t, {
    project: {
      [`${dir}/about.md`]: '- Skills: `be-sec`\n',
      [`${dir}/design.md`]: '# Design\n\n## Design Contract\n\n## Design Review\nNone.\n',
      [`${dir}/review-001.md`]: '# Review\nNo rubric.\n',
      '.claude/skills/be-sec/SKILL.md': backendSkill,
    },
  });
  assert.match(run(beBox, ['--check', 'design', dir], { expectStatus: 0 }).stdout, /^SKILLS_CHECK=pass$/m);
  // Review stage still enforces it
  assert.match(run(beBox, ['--check', 'review', dir], { expectStatus: 1 }).stdout, /^SKILLS_CHECK=fail$/m);

  // UX rubric skill without dedicated block IS enforced at design stage
  const uxBox = sandbox(t, {
    project: {
      [`${dir}/about.md`]: '- Skills: `ux-polish`\n',
      [`${dir}/design.md`]: '# Design\n\n## Design Contract\n\n## Design Review\nNone.\n',
      [`${dir}/design-review.md`]: '# Critique\nChecked default only.\n',
      '.claude/skills/ux-polish/SKILL.md': uxSkill,
    },
  });
  assert.match(run(uxBox, ['--check', 'design', dir], { expectStatus: 1 }).stdout, /^SKILLS_CHECK=fail$/m);
});

test('NITs: ~~~ fences in extractH2Section and no ~/.codeadd/manifest.json fallback', (t) => {
  const dir = '.codeadd/docs/features/0007F-nits';
  const box = sandbox(t, {
    project: {
      [`${dir}/about.md`]: '- Skills: `sample-domain` (preset: `vsl`)\n',
      [`${dir}/design-review.md`]: [
        '# Critique',
        '## Domain Skill Rubric: sample-domain (preset: vsl)',
        '- Above-the-Fold Clarity: ok',
        '- Integrity Gate: ok',
      ].join('\n'),
      [`${dir}/design.md`]: [
        '# Design',
        '~~~markdown',
        '## Design Review',
        'fake fenced section',
        '~~~',
        '## Domain Structure & Copy (preset: vsl)',
        '## Design Contract',
      ].join('\n'),
      '.claude/skills/sample-domain/SKILL.md': SAMPLE_SKILL_MD,
      '.claude/skills/sample-domain/references/presets/vsl.md': '# VSL\n',
    },
  });
  // Because ## Design Review only appeared inside ~~~ fence, design.md is missing ## Design Review
  const rFence = run(box, ['--check', 'design', dir], { expectStatus: 1 });
  assert.match(rFence.stdout, /missing ## Design Review section/);

  // Home manifest.json fallback is ignored: without project manifest, default root order (.claude before .cursor) applies
  const noProjManifestRoot = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fs-nomani-')));
  t.after(() => fs.rmSync(noProjManifestRoot, { recursive: true, force: true }));
  const proj = path.join(noProjManifestRoot, 'project');
  const home = path.join(noProjManifestRoot, 'home');
  const write = (base, rel, text) => {
    const p = path.join(base, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, text);
  };
  write(proj, `${dir}/about.md`, '- Skills: `alpha-skill`\n');
  write(proj, '.claude/skills/alpha-skill/SKILL.md', '# Claude\n');
  write(proj, '.cursor/skills/alpha-skill/SKILL.md', '# Cursor\n');
  write(home, '.codeadd/manifest.json', JSON.stringify({ providers: ['cursor'] }));

  const rNoMani = run({ project: proj, home }, [`${dir}/about.md`]);
  const out = parseOutput(rNoMani.stdout);
  assert.equal(out.meta.READ_FIRST, '.claude/skills/alpha-skill/SKILL.md');
});

test('MAJOR-A & MAJOR-2: --inline emits READ_FIRST at top, per-file END markers with line count, summary count, and enforces 20000-byte size cap', (t) => {
  const presetBody = '# Infoproduct Launch Preset\n\n## Section Order\n1. Hero\n2. Offer\n';
  const dir = '.codeadd/docs/features/0009F-inline';
  const box = sandbox(t, {
    project: {
      [`${dir}/about.md`]: '- Skills: `sample-domain` (preset: `infoproduct-launch`)\n',
      [`${dir}/subfeatures/SF01-hero/about.md`]: '# Hero\n',
      '.claude/skills/sample-domain/SKILL.md': SAMPLE_SKILL_MD,
      '.claude/skills/sample-domain/references/presets/infoproduct-launch.md': presetBody,
    },
  });

  const nonInline = run(box, [dir]).stdout;
  const inlineBefore = run(box, ['--inline', dir]).stdout;
  const inlineAfter = run(box, [dir, '--inline']).stdout;
  const inlineSf = run(box, [dir, 'SF01', '--inline']).stdout;
  assert.equal(inlineBefore, inlineAfter);
  assert.equal(inlineBefore, inlineSf);

  // Prefix up to inline section is identical to non-inline output (READ_FIRST, [prompt], [audit] unchanged)
  assert.ok(inlineBefore.startsWith(nonInline));
  const skillLines = SAMPLE_SKILL_MD.replace(/\r?\n$/, '').split(/\r?\n/).length;
  const presetLines = presetBody.replace(/\r?\n$/, '').split(/\r?\n/).length;
  const inlineTail = inlineBefore.slice(nonInline.length);
  const expectedInlineTail = [
    'READ_FIRST=.claude/skills/sample-domain/SKILL.md',
    'READ_FIRST=.claude/skills/sample-domain/references/presets/infoproduct-launch.md',
    '=== .claude/skills/sample-domain/SKILL.md ===',
    SAMPLE_SKILL_MD.replace(/\r?\n$/, ''),
    `=== END .claude/skills/sample-domain/SKILL.md (${skillLines} lines) ===`,
    '=== .claude/skills/sample-domain/references/presets/infoproduct-launch.md ===',
    presetBody.replace(/\r?\n$/, ''),
    `=== END .claude/skills/sample-domain/references/presets/infoproduct-launch.md (${presetLines} lines) ===`,
    '=== END DOMAIN SKILLS (2 files) ===',
    '',
  ].join('\n');
  assert.equal(inlineTail, expectedInlineTail);

  // Works across all 6 providers and $HOME fallback
  const providerRoots = [
    ['claude', '.claude'],
    ['codex', '.agents'],
    ['antigrav', '.agents'],
    ['cursor', '.cursor'],
    ['opencode', '.opencode'],
    ['zcode', '.zcode'],
  ];
  for (const [provider, rootDir] of providerRoots) {
    const pBox = sandbox(t, {
      providers: [provider],
      project: {
        [`${dir}/about.md`]: '- Skills: `sample-domain` (preset: `infoproduct-launch`)\n',
        [`${rootDir}/skills/sample-domain/SKILL.md`]: SAMPLE_SKILL_MD,
        [`${rootDir}/skills/sample-domain/references/presets/infoproduct-launch.md`]: presetBody,
      },
    });
    const pOut = run(pBox, ['--inline', `${dir}/about.md`]).stdout;
    assert.ok(pOut.includes(`=== ${rootDir}/skills/sample-domain/SKILL.md ===\n`), provider);
    assert.ok(pOut.includes(`=== END ${rootDir}/skills/sample-domain/SKILL.md (${skillLines} lines) ===\n`), provider);
    assert.ok(pOut.includes(`=== ${rootDir}/skills/sample-domain/references/presets/infoproduct-launch.md ===\n`), provider);
    assert.ok(pOut.includes(`=== END ${rootDir}/skills/sample-domain/references/presets/infoproduct-launch.md (${presetLines} lines) ===\n`), provider);
    assert.ok(pOut.endsWith('=== END DOMAIN SKILLS (2 files) ===\n'), provider);
  }

  // Absent Skills: and Skills: none stay byte-identical
  for (const aboutText of ['# Plain\n\nNo skills.\n', '- Skills: none\n']) {
    const plainBox = sandbox(t, {
      project: { [`${dir}/about.md`]: aboutText },
    });
    assert.equal(run(plainBox, ['--inline', dir]).stdout, run(plainBox, [dir]).stdout);
    assert.doesNotMatch(run(plainBox, ['--inline', dir]).stdout, /^=== /m);
    assert.doesNotMatch(run(plainBox, ['--inline', dir]).stdout, /=== END DOMAIN SKILLS/);
  }

  // Uninstalled skill keeps exact SKILL_NOTICE, byte-identical output, and exit 0
  const missBox = sandbox(t, {
    project: { [`${dir}/about.md`]: '- Skills: `ghost-skill` (preset: `nope`)\n' },
  });
  const missNonInline = run(missBox, [dir]);
  const missInline = run(missBox, ['--inline', dir]);
  assert.equal(missInline.stdout, missNonInline.stdout);
  assert.match(missInline.stdout, /SKILL_NOTICE=Note: domain skill ghost-skill listed in about\.md is not installed/);
  assert.doesNotMatch(missInline.stdout, /^=== /m);
  assert.doesNotMatch(missInline.stdout, /=== END DOMAIN SKILLS/);

  // Two-skill fixture exceeding 20,000 bytes skips inlining and instructs Read in full
  const bigLine = 'x'.repeat(200);
  const skillOneBody = `# Skill One\n\n${Array.from({ length: 60 }, (_, i) => `${i + 1}. ${bigLine}`).join('\n')}\n`;
  const skillTwoBody = `# Skill Two\n\n${Array.from({ length: 60 }, (_, i) => `${i + 1}. ${bigLine}`).join('\n')}\n`;
  const bigBox = sandbox(t, {
    project: {
      [`${dir}/about.md`]: '- Skills: `skill-one`, `skill-two`\n',
      '.claude/skills/skill-one/SKILL.md': skillOneBody,
      '.claude/skills/skill-two/SKILL.md': skillTwoBody,
    },
  });
  const bigOut = run(bigBox, ['--inline', dir]).stdout;
  assert.match(bigOut, /^READ_FIRST=\.claude\/skills\/skill-one\/SKILL\.md$/m);
  assert.match(bigOut, /^READ_FIRST=\.claude\/skills\/skill-two\/SKILL\.md$/m);
  assert.match(bigOut, /^INLINE=skipped \(size\): Read every READ_FIRST= path in full before dispatching\.$/m);
  assert.doesNotMatch(bigOut, /^=== \.claude\/skills\/skill-one\/SKILL\.md ===$/m);
  assert.doesNotMatch(bigOut, /=== END DOMAIN SKILLS/);

  // --inline with --check exits 2
  run(box, ['--check', 'design', dir, '--inline'], { expectStatus: 2 });
});

test('MAJOR-1: deterministic recovery for wrong prefix, bare feature ID, and omitted positional arg', (t) => {
  const dir = '.codeadd/docs/features/0001F-course-landing-page';
  const box = sandbox(t, {
    project: {
      [`${dir}/about.md`]: '- Skills: `sample-domain` (preset: `infoproduct-launch`)\n',
      [`${dir}/subfeatures/SF01-hero/about.md`]: '- Skills: `sf-domain`\n',
      '.claude/skills/sample-domain/SKILL.md': SAMPLE_SKILL_MD,
      '.claude/skills/sample-domain/references/presets/infoproduct-launch.md': '# Preset\n',
      '.claude/skills/sf-domain/SKILL.md': '# SF Domain\n',
    },
  });

  const canonical = run(box, ['--inline', dir]).stdout;
  const legacyPrefix = ['do' + 'cs', 'features'].join('/');

  // Missing .codeadd/ prefix recovers identically
  assert.equal(run(box, ['--inline', `${legacyPrefix}/0001F-course-landing-page`]).stdout, canonical);
  assert.equal(run(box, ['--inline', `${legacyPrefix}/0001F-course-landing-page/about.md`]).stdout, canonical);

  // Bare feature ID recovers identically (and with SFxx arg)
  assert.equal(run(box, ['--inline', '0001F']).stdout, canonical);
  assert.equal(run(box, ['--inline', '0001F', 'SF01']).stdout, run(box, ['--inline', dir, 'SF01']).stdout);

  // Wrong slug with unique feature ID recovers
  assert.equal(run(box, ['--inline', `${legacyPrefix}/0001F-wrong-slug`]).stdout, canonical);

  // No positional argument resolves single in-progress/pending feature
  assert.equal(run(box, []).stdout, run(box, [dir]).stdout);
  assert.equal(run(box, ['--inline']).stdout, canonical);

  // Ambiguous feature ID or multiple pending features refuse recovery and emit BOOTSTRAP=failed + HINT
  const ambigBox = sandbox(t, {
    project: {
      '.codeadd/docs/features/0001F-alpha/about.md': '- Skills: `sample-domain`\n',
      '.codeadd/docs/features/0001F-beta/about.md': '- Skills: `sample-domain`\n',
      '.claude/skills/sample-domain/SKILL.md': SAMPLE_SKILL_MD,
    },
  });
  for (const args of [['--inline', '0001F'], ['--inline']]) {
    const fail = run(ambigBox, args, { expectStatus: 2 });
    assert.match(fail.stdout, /^BOOTSTRAP=failed$/m);
    assert.match(fail.stdout, /^HINT=run node \.codeadd\/scripts\/status\.cjs/m);
  }

  // Exact .codeadd/ prefix still resolves when two features share the same ID prefix
  const exactAmbig = run(ambigBox, ['--inline', `${legacyPrefix}/0001F-alpha`]);
  assert.match(exactAmbig.stdout, /^FEATURE_SKILLS=sample-domain$/m);

  // Git branch resolves current feature even when another pending feature exists
  const gitBox = sandbox(t, {
    project: {
      '.codeadd/docs/features/0001F-alpha/about.md': '- Skills: `sample-domain`\n',
      '.codeadd/docs/features/0002F-beta/about.md': '- Skills: `sf-domain`\n',
      '.claude/skills/sample-domain/SKILL.md': SAMPLE_SKILL_MD,
      '.claude/skills/sf-domain/SKILL.md': '# SF Domain\n',
    },
  });
  spawnSync('git', ['init', '-b', 'feature/0002F-beta'], { cwd: gitBox.project, encoding: 'utf8' });
  const branchResolved = run(gitBox, ['--inline']).stdout;
  assert.match(branchResolved, /^FEATURE_SKILLS=sf-domain$/m);
  assert.match(branchResolved, /=== END \.claude\/skills\/sf-domain\/SKILL\.md \(1 lines\) ===/);
});
