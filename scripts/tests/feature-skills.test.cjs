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

test('bad CLI args and unreadable paths exit 2', (t) => {
  const box = sandbox(t);
  run(box, [], { expectStatus: 2 });
  run(box, ['/does-not-exist/about.md'], { expectStatus: 2 });
  run(box, ['--check', 'unknown-stage', '.'], { expectStatus: 2 });
  run(box, ['--check', 'design'], { expectStatus: 2 });
  run(box, ['--check', 'design', '/does-not-exist'], { expectStatus: 2 });
});
