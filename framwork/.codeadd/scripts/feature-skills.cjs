#!/usr/bin/env node
'use strict';
// ============================================
// FEATURE-SKILLS (native)
// Generic `- Skills:` resolver and compliance gate across all 6 providers.
// Parses `- Skills:` from about.md, locates installed SKILL.md + preset/ref
// files across project and $HOME provider directories, extracts generic rubric
// and design-block metadata, and verifies application at design, plan, and
// review gates.
//
// Rubric check floor: when a skill's rubric defines >= 2 items, the gate
// requires >= 2 cited item titles as a deterministic floor (1 when 1).
// At review stage, a `Domain Skill Rubric` heading/finding citing the skill
// also satisfies the rubric floor.
// ============================================
// Usage:
//   node .codeadd/scripts/feature-skills.cjs [--inline] <ABOUT_OR_DIR> [SFxx]
//   node .codeadd/scripts/feature-skills.cjs --check <design|plan|review> <SCOPE_OR_FEATURE_DIR> [ABOUT_PATH]
//
// Exit codes:
//   Resolve mode: 0 always (including no skills or missing skills); 2 on CLI misuse.
//   Check mode:   0 on pass or skip; 1 on fail; 2 on CLI misuse.
//
// Dependencies: Node built-ins, ./docs-root.cjs, ./get-branch-metadata.cjs.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { DOCS_ROOT, DOCS_LAYOUT, docsRoot, repoTop, toPosix } = require('./docs-root.cjs');
const { branchMetadata, currentBranch } = require('./get-branch-metadata.cjs');

const PROVIDER_PROJECT_ROOTS = {
  claude: ['.claude'],
  codex: ['.agents'],
  antigrav: ['.agents', '.agent'],
  cursor: ['.cursor'],
  opencode: ['.opencode'],
  zcode: ['.agents', '.zcode'],
};
const DEFAULT_PROJECT_ROOTS = ['.claude', '.agents', '.cursor', '.opencode', '.zcode', '.agent'];

const PROVIDER_HOME_ROOTS = {
  claude: ['.claude'],
  codex: ['.agents'],
  antigrav: ['.agents'],
  cursor: ['.cursor'],
  opencode: ['.config/opencode'],
  zcode: ['.agents', '.zcode'],
};
const DEFAULT_HOME_ROOTS = ['.claude', '.agents', '.cursor', '.config/opencode', '.zcode'];

const VALID_STAGES = new Set(['design', 'plan', 'review']);

const isFile = (f) => {
  try { return fs.statSync(f).isFile(); } catch { return false; }
};
const isDir = (d) => {
  try { return fs.statSync(d).isDirectory(); } catch { return false; }
};
const readText = (f) => {
  try { return fs.readFileSync(f, 'utf8'); } catch { return null; }
};
const readJson = (f) => {
  try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; }
};

function findDocsRootAbove(targetPath) {
  const abs = path.resolve(targetPath);
  let dir = isFile(abs) ? path.dirname(abs) : abs;
  for (;;) {
    if (toPosix(path.join(path.basename(path.dirname(dir)), path.basename(dir))) === DOCS_ROOT) {
      return dir;
    }
    const up = path.dirname(dir);
    if (up === dir) return null;
    dir = up;
  }
}

function projectRootFromTarget(targetPath, cwd) {
  const docs = findDocsRootAbove(targetPath);
  if (docs) return path.dirname(path.dirname(docs));
  return repoTop(cwd);
}

function listSubdirs(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort();
  } catch {
    return [];
  }
}

function resolveAboutForDir(dir, sf) {
  const mainAbout = path.join(dir, 'about.md');
  if (sf) {
    const subDir = path.join(dir, 'subfeatures');
    const prefix = `${sf}-`;
    for (const name of listSubdirs(subDir)) {
      if (name.startsWith(prefix)) {
        const candidate = path.join(subDir, name, 'about.md');
        if (isFile(candidate)) {
          const text = readText(candidate);
          if (text && parseSkillsFromText(text).length > 0) return [candidate];
          return isFile(mainAbout) ? [candidate, mainAbout] : [candidate];
        }
      }
    }
  }
  return isFile(mainAbout) ? [mainAbout] : [];
}

function resolveAboutPaths({ target, sf }) {
  const abs = path.resolve(target);
  if (isFile(abs)) return [abs];
  if (!isDir(abs)) return null;

  const paths = resolveAboutForDir(abs, sf);
  if (!sf) {
    const mainText = paths.length ? readText(paths[0]) : null;
    const mainHasSkills = mainText ? parseSkillsFromText(mainText).length > 0 : false;
    if (!mainHasSkills) {
      const subDir = path.join(abs, 'subfeatures');
      for (const name of listSubdirs(subDir)) {
        const subAbout = path.join(subDir, name, 'about.md');
        if (isFile(subAbout) && !paths.includes(subAbout)) paths.push(subAbout);
      }
    }
  }
  return paths;
}

function splitTopLevelItems(str) {
  const items = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < str.length; i += 1) {
    const ch = str[i];
    if (ch === '(') depth += 1;
    else if (ch === ')' && depth > 0) depth -= 1;
    else if ((ch === ',' || ch === ';') && depth === 0) {
      items.push(str.slice(start, i));
      start = i + 1;
    }
  }
  items.push(str.slice(start));
  return items.map((s) => s.trim()).filter(Boolean);
}

function parseSkillOptions(raw) {
  if (!raw) return {};
  const opts = {};
  for (const part of raw.split(/[,;]/)) {
    const m = /^\s*([a-z0-9_-]+)\s*:\s*(.+?)\s*$/i.exec(part);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const val = m[2].trim().replace(/^[`'"]+|[`'"]+$/g, '').trim();
    if (val) opts[key] = val;
  }
  return opts;
}

function formatSkillToken(name, options) {
  const keys = Object.keys(options);
  if (!keys.length) return name;
  return `${name}(${keys.map((k) => `${k}:${options[k]}`).join(',')})`;
}

function parseSkillsFromText(text) {
  const lines = String(text || '').split(/\r?\n/);
  let inFence = false;
  const parsed = [];
  const seen = new Set();

  for (const line of lines) {
    if (/^\s*(?:```|~~~)/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const lineMatch = /^\s*[-*]\s+Skills:\s*(.+)$/i.exec(line);
    if (!lineMatch) continue;

    for (const seg of splitTopLevelItems(lineMatch[1])) {
      const m = /^`?([a-z0-9][a-z0-9-]*)`?(?:\s*\(([^)]+)\))?$/i.exec(seg);
      if (!m) continue;
      const name = m[1].trim();
      if (name.toLowerCase() === 'none') continue;
      const options = parseSkillOptions(m[2]);
      const token = formatSkillToken(name, options);
      if (seen.has(token)) continue;
      seen.add(token);
      parsed.push({ name, options, token });
    }
  }
  return parsed;
}

function orderedRoots(project) {
  const manifest = readJson(path.join(project, '.codeadd', 'manifest.json'));
  const providers = manifest && Array.isArray(manifest.providers) ? manifest.providers : [];

  const unique = (list) => {
    const out = [];
    for (const item of list) {
      if (!out.includes(item)) out.push(item);
    }
    return out;
  };

  const projPrio = [];
  const homePrio = [];
  for (const p of providers) {
    if (PROVIDER_PROJECT_ROOTS[p]) projPrio.push(...PROVIDER_PROJECT_ROOTS[p]);
    if (PROVIDER_HOME_ROOTS[p]) homePrio.push(...PROVIDER_HOME_ROOTS[p]);
  }
  return {
    projectRoots: unique([...projPrio, ...DEFAULT_PROJECT_ROOTS]),
    homeRoots: unique([...homePrio, ...DEFAULT_HOME_ROOTS]),
  };
}

function locateSkillDir(name, project, home, fallbackProject = null) {
  const { projectRoots, homeRoots } = orderedRoots(project);
  for (const r of projectRoots) {
    const dir = path.join(project, r, 'skills', name);
    if (isFile(path.join(dir, 'SKILL.md'))) return { skillDir: dir, inProject: true };
  }
  for (const r of homeRoots) {
    const dir = path.join(home, r, 'skills', name);
    if (isFile(path.join(dir, 'SKILL.md'))) return { skillDir: dir, inProject: false };
  }
  if (fallbackProject && fallbackProject !== project) {
    const fb = orderedRoots(fallbackProject);
    for (const r of fb.projectRoots) {
      const dir = path.join(fallbackProject, r, 'skills', name);
      if (isFile(path.join(dir, 'SKILL.md'))) return { skillDir: dir, inProject: false };
    }
  }
  return null;
}

function safeInsideDir(baseDir, candidatePath) {
  const base = path.resolve(baseDir);
  const target = path.resolve(candidatePath);
  const rel = path.relative(base, target);
  return Boolean(rel) && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function resolvePresetOrRef(skillDir, skillText, val) {
  if (!val || val.includes('..') || path.isAbsolute(val) || /[\\/]/.test(val)) {
    return null;
  }

  const linkRe = /\[[^\]]*\]\(([^)\s]+)(?:\s+["'][^"']*["'])?\)/g;
  let m;
  while ((m = linkRe.exec(skillText))) {
    const rawTarget = m[1].split('#')[0].split('?')[0];
    if (!rawTarget || /^[a-z]+:\/\//i.test(rawTarget) || rawTarget.startsWith('mailto:')) continue;
    if (rawTarget.endsWith('.md') && path.basename(rawTarget, '.md') === val) {
      const candidate = path.resolve(skillDir, rawTarget);
      if (safeInsideDir(skillDir, candidate) && isFile(candidate)) return candidate;
    }
  }

  const fallbacks = [
    path.join('references', 'presets', `${val}.md`),
    path.join('presets', `${val}.md`),
    path.join('references', `${val}.md`),
    `${val}.md`,
  ];
  for (const rel of fallbacks) {
    const candidate = path.resolve(skillDir, rel);
    if (safeInsideDir(skillDir, candidate) && isFile(candidate)) return candidate;
  }
  return null;
}

function extractRubric(skillText) {
  const lines = String(skillText || '').split(/\r?\n/);
  let inFence = false;
  let start = -1;
  let level = 2;
  let heading = null;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^\s*(?:```|~~~)/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const m = /^(#{2,3})\s+(.*\bRubric\b.*)$/i.exec(line);
    if (m) {
      level = m[1].length;
      heading = m[2].trim();
      start = i;
      break;
    }
  }
  if (start === -1) return null;

  const sectionLines = [];
  inFence = false;
  for (let i = start + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^\s*(?:```|~~~)/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (!inFence) {
      const h = /^(#{1,3})\s+/.exec(line);
      if (h && h[1].length <= level) break;
      sectionLines.push(line);
    }
  }

  const items = [];
  const itemRe = /^\s*(?:\d+\.|[-*])\s*\*\*([^:*]+?):?\*\*/gm;
  const body = sectionLines.join('\n');
  let im;
  while ((im = itemRe.exec(body))) {
    const title = im[1].trim();
    if (title && !items.includes(title)) items.push(title);
  }
  return { heading, items };
}

function extractDesignBlock(skillText, preset) {
  const lines = String(skillText || '').split(/\r?\n/);
  let inFence = false;
  let start = -1;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^\s*(?:```|~~~)/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (!inFence && /^##\s+Dedicated\s+`?design\.md`?\s+Block\b/i.test(line)) {
      start = i;
      break;
    }
  }
  if (start === -1) return null;

  inFence = false;
  let insideFirstFence = false;
  for (let i = start + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^\s*```/.test(line)) {
      if (!inFence) {
        inFence = true;
        insideFirstFence = true;
      } else {
        break;
      }
      continue;
    }
    if (!inFence && /^#{1,2}\s+/.test(line)) break;
    if (insideFirstFence) {
      const hm = /^##\s+(.+)$/.exec(line);
      if (hm) {
        const heading = `## ${hm[1].trim()}`;
        return preset ? heading.replace(/<name>/g, preset) : heading;
      }
    }
  }
  return null;
}

function formatReadPath(filePath, project, inProject) {
  return inProject ? toPosix(path.relative(project, filePath)) : toPosix(path.resolve(filePath));
}

function formatLabel(name, options) {
  const parts = [];
  if (options.preset) parts.push(`preset: ${options.preset}`);
  if (options.ref) parts.push(`ref: ${options.ref}`);
  for (const [k, v] of Object.entries(options)) {
    if (k !== 'preset' && k !== 'ref') parts.push(`${k}: ${v}`);
  }
  return parts.length ? `${name} (${parts.join(', ')})` : name;
}

function resolveSkills({ aboutPaths, project, home = os.homedir(), fallbackProject = null }) {
  const rawEntries = [];
  const seenTokens = new Set();
  for (const p of aboutPaths) {
    const text = readText(p);
    if (!text) continue;
    for (const item of parseSkillsFromText(text)) {
      if (!seenTokens.has(item.token)) {
        seenTokens.add(item.token);
        rawEntries.push(item);
      }
    }
  }

  const installed = [];
  const notices = [];
  const readFirst = [];
  const readFirstFiles = [];
  const addReadFirst = (rel, abs) => {
    if (!readFirst.includes(rel)) {
      readFirst.push(rel);
      readFirstFiles.push({ path: rel, absPath: abs });
    }
  };

  for (const entry of rawEntries) {
    const loc = locateSkillDir(entry.name, project, home, fallbackProject);
    if (!loc) {
      notices.push(`Note: domain skill ${entry.name} listed in about.md is not installed — continuing without it`);
      continue;
    }
    const skillMdPath = path.join(loc.skillDir, 'SKILL.md');
    const skillText = readText(skillMdPath) || '';
    const skillRel = formatReadPath(skillMdPath, project, loc.inProject);
    const paths = [skillRel];
    addReadFirst(skillRel, skillMdPath);

    for (const key of ['preset', 'ref']) {
      const val = entry.options[key];
      if (!val) continue;
      const refPath = resolvePresetOrRef(loc.skillDir, skillText, val);
      if (refPath) {
        const refRel = formatReadPath(refPath, project, loc.inProject);
        paths.push(refRel);
        addReadFirst(refRel, refPath);
      } else {
        notices.push(`Note: ${key} "${val}" for domain skill ${entry.name} was not found — continuing with SKILL.md only`);
      }
    }

    const preset = entry.options.preset || null;
    const rubric = extractRubric(skillText);
    const designBlock = extractDesignBlock(skillText, preset);
    const label = formatLabel(entry.name, entry.options);

    installed.push({
      name: entry.name,
      options: entry.options,
      preset,
      token: entry.token,
      label,
      paths,
      rubric,
      designBlock,
    });
  }

  return { declared: rawEntries, installed, notices, readFirst, readFirstFiles };
}

const INLINE_MAX_BYTES = 20000;
const BOOTSTRAP_FAILED_OUTPUT = [
  'BOOTSTRAP=failed',
  'HINT=run node .codeadd/scripts/status.cjs and use its DIR line; or Read in full every path on the DOMAIN_SKILL=... | Read first: line.',
].join('\n');

function renderInlineBodies(res) {
  if (!res || !res.installed || !res.installed.length) return '';
  const files = Array.isArray(res.readFirstFiles)
    ? res.readFirstFiles
    : (res.readFirst || []).map((rf) => ({ path: rf, absPath: rf }));
  const readFirstLines = [];
  const bodyLines = [];
  let count = 0;
  for (const file of files) {
    const body = readText(file.absPath);
    if (body === null) continue;
    const trimmed = body.replace(/\r?\n$/, '');
    const lineCount = trimmed === '' ? 0 : trimmed.split(/\r?\n/).length;
    readFirstLines.push(`READ_FIRST=${file.path}`);
    bodyLines.push(`=== ${file.path} ===`);
    bodyLines.push(trimmed);
    bodyLines.push(`=== END ${file.path} (${lineCount} lines) ===`);
    count += 1;
  }
  if (!count) return '';
  const fullBlock = [
    ...readFirstLines,
    ...bodyLines,
    `=== END DOMAIN SKILLS (${count} files) ===`,
  ].join('\n');
  if (Buffer.byteLength(fullBlock, 'utf8') > INLINE_MAX_BYTES) {
    return [
      ...readFirstLines,
      'INLINE=skipped (size): Read every READ_FIRST= path in full before dispatching.',
    ].join('\n');
  }
  return fullBlock;
}

function renderResolve(res, { inline = false } = {}) {
  const lines = [];
  if (!res.installed.length) {
    lines.push('FEATURE_SKILLS=none');
    lines.push('READ_FIRST=none');
    for (const n of res.notices) lines.push(`SKILL_NOTICE=${n}`);
    lines.push('[prompt]', '(no domain skills)');
    lines.push('[audit]', '(no domain skills)');
    return lines.join('\n');
  }

  lines.push(`FEATURE_SKILLS=${res.installed.map((s) => s.token).join(',')}`);
  for (const rf of res.readFirst) lines.push(`READ_FIRST=${rf}`);
  for (const n of res.notices) lines.push(`SKILL_NOTICE=${n}`);
  for (const s of res.installed) {
    if (s.rubric) lines.push(`SKILL_RUBRIC=${s.name}:${s.rubric.heading}`);
    if (s.designBlock) lines.push(`SKILL_DESIGN_BLOCK=${s.name}:${s.designBlock}`);
  }

  lines.push('[prompt]');
  for (const s of res.installed) {
    lines.push(`DOMAIN_SKILL=${s.label} | Read first: ${s.paths.join(', ')}`);
  }

  lines.push('[audit]');
  for (const s of res.installed) {
    const rubricClause = s.rubric
      ? `apply "${s.rubric.heading}" IN ADDITION to the default rubric`
      : 'apply any audit criteria in SKILL.md IN ADDITION to the default rubric';
    lines.push(
      `DOMAIN_SKILL=${s.label} | Read first: ${s.paths.join(', ')} | Audit rubric: ${rubricClause}; emit "## Domain Skill Rubric: ${s.label}" citing checked items and report violations as findings`,
    );
  }

  if (inline) {
    const inlineBlock = renderInlineBodies(res);
    if (inlineBlock) lines.push(inlineBlock);
  }

  return lines.join('\n');
}

function extractH2Section(text, headingRe, { includeHeading = false } = {}) {
  const lines = String(text || '').split(/\r?\n/);
  let inFence = false;
  let start = -1;
  for (let i = 0; i < lines.length; i += 1) {
    if (/^\s*(?:```|~~~)/.test(lines[i])) {
      inFence = !inFence;
      continue;
    }
    if (!inFence && headingRe.test(lines[i])) {
      start = i;
      break;
    }
  }
  if (start === -1) return null;
  const out = includeHeading ? [lines[start]] : [];
  inFence = false;
  for (let i = start + 1; i < lines.length; i += 1) {
    const l = lines[i];
    if (/^\s*(?:```|~~~)/.test(l)) {
      inFence = !inFence;
      continue;
    }
    if (!inFence && /^#{1,2}\s+/.test(l)) break;
    out.push(l);
  }
  return out.join('\n');
}

function isDesignStageSkill(skill) {
  return Boolean(
    skill.designBlock ||
    (skill.rubric && /\b(design|ux|ui)\b/i.test(skill.rubric.heading)),
  );
}

function rubricEvidenceErrors(text, skill, artifactName) {
  const errors = [];
  const lower = text.toLowerCase();
  if (!text.includes(skill.name)) {
    errors.push(`${artifactName} does not mention ${skill.name}`);
  }
  if (skill.preset && !text.includes(skill.preset)) {
    errors.push(`${artifactName} does not mention preset ${skill.preset}`);
  }
  if (skill.rubric) {
    const hasMarker =
      lower.includes(skill.rubric.heading.toLowerCase()) ||
      lower.includes('domain skill rubric');
    if (!hasMarker) {
      errors.push(`${artifactName} lacks "${skill.rubric.heading}" / Domain Skill Rubric marker`);
    }
    const items = skill.rubric.items;
    if (items.length >= 2) {
      const matched = items.filter((it) => lower.includes(it.toLowerCase())).length;
      if (matched < 2) {
        errors.push(`${artifactName} cites ${matched}/2 required rubric items from "${skill.rubric.heading}"`);
      }
    } else if (items.length === 1 && !lower.includes(items[0].toLowerCase())) {
      errors.push(`${artifactName} omits rubric item "${items[0]}"`);
    }
  }
  return errors;
}

function designDocErrors(designText, skill) {
  const errors = [];
  if (skill.designBlock) {
    const needle = skill.designBlock.includes('<name>')
      ? skill.designBlock.split('(preset:')[0].trim()
      : skill.designBlock;
    const blockIdx = designText.indexOf(needle);
    if (blockIdx === -1) {
      errors.push(`design.md is missing dedicated block "${needle}"`);
    } else {
      const contractIdx = designText.indexOf('## Design Contract');
      if (contractIdx !== -1 && blockIdx > contractIdx) {
        errors.push(`design.md places "${needle}" after ## Design Contract`);
      }
    }
  }

  if (extractH2Section(designText, /^##\s+Design Review\b/i) === null) {
    errors.push('design.md is missing ## Design Review section');
  }
  return errors;
}

function designCarriesRubricTrail(designText, skill) {
  const rubricSection = extractH2Section(designText, /^##\s+Domain Skill Rubric\b/i, { includeHeading: true });
  const reviewSection = extractH2Section(designText, /^##\s+Design Review\b/i);
  const trailText = [rubricSection || '', reviewSection || ''].join('\n');
  if (!trailText.includes(skill.name)) return false;
  if (skill.preset && !designText.includes(skill.preset)) return false;
  if (skill.rubric) {
    const lower = trailText.toLowerCase();
    const items = skill.rubric.items;
    if (items.length >= 2) {
      return items.filter((it) => lower.includes(it.toLowerCase())).length >= 2;
    }
    if (items.length === 1) {
      return lower.includes(items[0].toLowerCase());
    }
    return (
      lower.includes(skill.rubric.heading.toLowerCase()) ||
      lower.includes('domain skill rubric')
    );
  }
  return true;
}

function highestReviewFile(dir) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return null;
  }
  let best = null;
  let bestNum = -1;
  for (const e of entries) {
    if (!e.isFile()) continue;
    const m = /^review-(\d+)\.md$/.exec(e.name);
    if (!m) continue;
    const num = parseInt(m[1], 10);
    if (num > bestNum) {
      bestNum = num;
      best = path.join(dir, e.name);
    }
  }
  return best;
}

function checkStage({ stage, dir, aboutPaths, project, home = os.homedir(), docOverride = null }) {
  const res = resolveSkills({ aboutPaths, project, home });
  if (!res.installed.length) {
    return { status: 'skip', notices: res.notices, failures: [] };
  }

  const failures = [];
  const addFails = (skillName, msgs) => {
    for (const detail of msgs) failures.push({ skill: skillName, detail });
  };

  if (stage === 'design') {
    const reviewPath = path.join(dir, 'design-review.md');
    const designPath = docOverride || path.join(dir, 'design.md');
    const reviewText = readText(reviewPath);
    const designText = readText(designPath);

    for (const s of res.installed) {
      if (!isDesignStageSkill(s)) continue;

      if (reviewText !== null) {
        addFails(s.name, rubricEvidenceErrors(reviewText, s, 'design-review.md'));
      } else if (designText === null || !designCarriesRubricTrail(designText, s)) {
        addFails(s.name, ['missing design-review.md']);
      }

      if (designText === null) addFails(s.name, ['missing design.md']);
      else addFails(s.name, designDocErrors(designText, s));
    }
  } else if (stage === 'plan') {
    const designPath = path.join(dir, 'design.md');
    const planPath = docOverride || path.join(dir, 'plan.md');
    const designText = readText(designPath);
    const planText = readText(planPath);

    for (const s of res.installed) {
      if (planText === null) {
        addFails(s.name, ['missing plan.md']);
      } else {
        const combined = `${designText || ''}\n${planText}`;
        if (!combined.includes(s.name)) {
          addFails(s.name, [
            `neither design.md nor plan.md mentions ${s.name} — add "- Domain skill: ${s.label}" to plan.md`,
          ]);
        } else if (s.preset && !combined.includes(s.preset)) {
          addFails(s.name, [
            `neither design.md nor plan.md mentions preset ${s.preset} — add "- Domain skill: ${s.label}" to plan.md`,
          ]);
        }
      }
    }
  } else if (stage === 'review') {
    const reviewFile = highestReviewFile(dir);
    const reviewText = reviewFile ? readText(reviewFile) : null;
    const label = reviewFile ? path.basename(reviewFile) : 'review-NNN.md';

    for (const s of res.installed) {
      if (reviewText === null) {
        addFails(s.name, ['missing review-NNN.md']);
        continue;
      }
      if (!reviewText.includes(s.name)) {
        addFails(s.name, [`${label} does not mention ${s.name}`]);
      }
      if (s.preset && !reviewText.includes(s.preset)) {
        addFails(s.name, [`${label} does not mention preset ${s.preset}`]);
      }
      if (s.rubric) {
        const lower = reviewText.toLowerCase();
        const items = s.rubric.items;
        const matched = items.filter((it) => lower.includes(it.toLowerCase())).length;
        const hasSummaryOrFinding = reviewText
          .split(/\r?\n/)
          .some((l) => /domain skill rubric/i.test(l) && l.includes(s.name));
        const itemsOk =
          items.length >= 2 ? matched >= 2 : items.length === 1 ? matched >= 1 : true;
        if (!itemsOk && !hasSummaryOrFinding) {
          addFails(s.name, [
            `${label} lacks rubric items or a Domain Skill Rubric finding citing ${s.name}`,
          ]);
        }
      }
    }
  }

  return {
    status: failures.length ? 'fail' : 'pass',
    notices: res.notices,
    failures,
  };
}

function checkDocument(docFile, schema, { home = os.homedir() } = {}) {
  if (schema !== 'feature-design' && schema !== 'feature-plan') return [];
  const abs = path.resolve(docFile);
  const dir = path.dirname(abs);
  let aboutPath = path.join(dir, 'about.md');
  if (!isFile(aboutPath) && path.basename(path.dirname(dir)) === 'subfeatures') {
    const parentAbout = path.join(dir, '..', '..', 'about.md');
    if (isFile(parentAbout)) aboutPath = parentAbout;
  }
  if (!isFile(aboutPath)) return [];

  const project = projectRootFromTarget(abs, dir);
  const stage = schema === 'feature-design' ? 'design' : 'plan';
  const result = checkStage({
    stage,
    dir,
    aboutPaths: [aboutPath],
    project,
    home,
    docOverride: abs,
  });
  return result.failures.map((f) => `${f.skill} — ${f.detail}`);
}

function uniqueExistingPaths(candidates) {
  const seen = new Set();
  const matches = [];
  for (const candidate of candidates) {
    if (!candidate) continue;
    if (!isFile(candidate) && !isDir(candidate)) continue;
    let key;
    try {
      key = fs.realpathSync(candidate);
    } catch {
      key = path.resolve(candidate);
    }
    if (seen.has(key)) continue;
    seen.add(key);
    matches.push(path.resolve(candidate));
  }
  return matches;
}

function recoverTargetPath(targetArg, cwd = process.cwd()) {
  const top = repoTop(cwd);
  const docs = docsRoot(cwd);
  const featuresRoot = path.join(docs, DOCS_LAYOUT.features);

  if (!path.isAbsolute(targetArg)) {
    const exactCandidates = [];
    if (!/^\.codeadd(?:[\\/]|$)/.test(targetArg)) {
      exactCandidates.push(path.resolve(cwd, '.codeadd', targetArg));
      exactCandidates.push(path.resolve(top, '.codeadd', targetArg));
    }
    exactCandidates.push(path.resolve(docs, targetArg));
    exactCandidates.push(path.resolve(featuresRoot, targetArg));
    const exactMatches = uniqueExistingPaths(exactCandidates);
    if (exactMatches.length === 1) return exactMatches[0];
    if (exactMatches.length > 1) return null;
  }

  if (!isDir(featuresRoot)) return null;
  const idSet = new Set();
  for (const m of String(targetArg).matchAll(/(?:^|[\\/])([0-9]{4}[A-Z])(?:-|[\\/]|$)/g)) {
    idSet.add(m[1]);
  }
  if (idSet.size !== 1) return null;
  const [featureId] = [...idSet];
  const idMatches = listSubdirs(featuresRoot).filter(
    (name) => name === featureId || name.startsWith(`${featureId}-`),
  );
  if (idMatches.length === 1) return path.join(featuresRoot, idMatches[0]);
  return null;
}

function resolveCurrentFeatureDir(cwd = process.cwd()) {
  const top = repoTop(cwd);
  const featuresRoot = path.join(docsRoot(cwd), DOCS_LAYOUT.features);
  if (!isDir(featuresRoot)) return null;

  const meta = branchMetadata(currentBranch(cwd));
  const featureSlug = meta.FEATURE_SLUG;
  if (featureSlug) {
    const candidate = path.join(featuresRoot, featureSlug);
    return isDir(candidate) ? candidate : null;
  }

  const pendingDirs = [];
  for (const dname of listSubdirs(featuresRoot)) {
    if (!/^[0-9]{4}[A-Z]-/.test(dname)) continue;
    const fdir = path.join(featuresRoot, dname);
    if (!isFile(path.join(fdir, 'about.md'))) continue;
    if (isFile(path.join(fdir, 'changelog.md'))) continue;
    const br = spawnSync('git', ['branch', '--list', `*/${dname}`], {
      cwd: top,
      encoding: 'utf8',
    });
    if (br.status === 0 && (br.stdout || '').trim() !== '') continue;
    pendingDirs.push(fdir);
  }
  return pendingDirs.length === 1 ? pendingDirs[0] : null;
}

function main(argv) {
  const args = argv.slice(2);

  if (args[0] === '--check') {
    const [, stage, dirArg, aboutArg] = args;
    if (!stage || !VALID_STAGES.has(stage) || !dirArg || args.length > 4 || args.includes('--inline')) {
      process.stderr.write('Usage: feature-skills.cjs --check <design|plan|review> <SCOPE_OR_FEATURE_DIR> [ABOUT_PATH]\n');
      return 2;
    }
    const absDir = path.resolve(dirArg);
    if (!isDir(absDir)) {
      process.stderr.write(`Cannot read directory: ${dirArg}\n`);
      return 2;
    }
    let aboutPaths;
    if (aboutArg) {
      const absAbout = path.resolve(aboutArg);
      if (!isFile(absAbout)) {
        process.stderr.write(`Cannot read about file: ${aboutArg}\n`);
        return 2;
      }
      aboutPaths = [absAbout];
    } else {
      aboutPaths = resolveAboutPaths({
        target: absDir,
        sf: null,
      }) || [];
    }

    const project = projectRootFromTarget(absDir, process.cwd());
    const result = checkStage({ stage, dir: absDir, aboutPaths, project });
    const out = [`SKILLS_CHECK=${result.status}`];
    for (const n of result.notices) out.push(`SKILL_NOTICE=${n}`);
    for (const f of result.failures) out.push(`FAIL: ${f.skill} — ${f.detail}`);
    process.stdout.write(`${out.join('\n')}\n`);
    return result.status === 'fail' ? 1 : 0;
  }

  let inline = false;
  const positional = [];
  for (const a of args) {
    if (a === '--inline') inline = true;
    else positional.push(a);
  }

  if (positional.length > 2 || positional[0] === '--check') {
    process.stderr.write(
      'Usage: feature-skills.cjs [--inline] [<ABOUT_OR_DIR> [SFxx]]\n' +
      '       feature-skills.cjs --check <design|plan|review> <SCOPE_OR_FEATURE_DIR> [ABOUT_PATH]\n',
    );
    process.stdout.write(`${BOOTSTRAP_FAILED_OUTPUT}\n`);
    return 2;
  }

  if (positional.length === 0) {
    const currentDir = resolveCurrentFeatureDir(process.cwd());
    if (!currentDir) {
      process.stderr.write(
        'Usage: feature-skills.cjs [--inline] [<ABOUT_OR_DIR> [SFxx]]\n' +
        '       feature-skills.cjs --check <design|plan|review> <SCOPE_OR_FEATURE_DIR> [ABOUT_PATH]\n',
      );
      process.stdout.write(`${BOOTSTRAP_FAILED_OUTPUT}\n`);
      return 2;
    }
    const aboutPaths = inScopeAboutPaths(currentDir);
    const project = projectRootFromTarget(currentDir, process.cwd());
    const res = resolveSkills({ aboutPaths, project });
    process.stdout.write(`${renderResolve(res, { inline })}\n`);
    return 0;
  }

  const [targetArg, sfArg] = positional;
  let resolvedTarget = targetArg;
  let aboutPaths = resolveAboutPaths({
    target: targetArg,
    sf: sfArg || null,
  });
  if (aboutPaths === null) {
    const recovered = recoverTargetPath(targetArg, process.cwd());
    if (recovered) {
      resolvedTarget = recovered;
      aboutPaths = resolveAboutPaths({
        target: recovered,
        sf: sfArg || null,
      });
    }
  }
  if (aboutPaths === null) {
    process.stderr.write(`Cannot read path: ${targetArg}\n`);
    process.stdout.write(`${BOOTSTRAP_FAILED_OUTPUT}\n`);
    return 2;
  }
  const project = projectRootFromTarget(resolvedTarget, process.cwd());
  const res = resolveSkills({ aboutPaths, project });
  process.stdout.write(`${renderResolve(res, { inline })}\n`);
  return 0;
}

/** First `in_progress` (else `pending`) subfeature ID from an epic.md table, or ''. */
function activeEpicSubfeature(epicMdPath) {
  const content = readText(epicMdPath);
  if (!content) return '';
  let header = false;
  let anyHeader = false;
  let statusIdx = 0;
  let idIdx = 0;
  let inprog = '';
  let pend = '';

  for (const line of content.split(/\r?\n/)) {
    if (!line.startsWith('|')) {
      header = false;
      statusIdx = 0;
      idIdx = 0;
      continue;
    }
    const cells = line.split('|');
    if (!header) {
      for (let i = 1; i < cells.length; i += 1) {
        const c = cells[i].trim().toLowerCase();
        if (c === 'status') statusIdx = i;
        if (c === 'sf' || c === 'id') idIdx = i;
      }
      if (statusIdx && idIdx) { header = true; anyHeader = true; }
      continue;
    }
    const id = (cells[idIdx] || '').trim();
    if (!/^SF[0-9]+$/.test(id)) continue;
    const st = (cells[statusIdx] || '').trim().toLowerCase();
    if (st === 'in_progress' && !inprog) inprog = id;
    else if (st === 'pending' && !pend) pend = id;
  }
  if (anyHeader) return inprog || pend;

  const rows = content.split(/\r?\n/).filter((l) => /^\| SF[0-9]+/.test(l));
  const byStatus = (s) => {
    const re = new RegExp(`\\|[ \\t]*${s}[ \\t]*\\|`);
    const hit = rows.find((r) => re.test(r));
    return hit ? (/SF[0-9]+/.exec(hit) || [''])[0] : '';
  };
  return byStatus('in_progress') || byStatus('pending');
}

/** Resolve in-scope about.md path(s) for a feature or epic directory. */
function inScopeAboutPaths(featureAbs) {
  const mainAbout = path.join(featureAbs, 'about.md');
  const mainText = readText(mainAbout);
  if (mainText && parseSkillsFromText(mainText).length > 0) {
    return [mainAbout];
  }
  const sf = activeEpicSubfeature(path.join(featureAbs, 'epic.md'));
  if (sf) {
    const sfPaths = resolveAboutPaths({ target: featureAbs, sf });
    if (sfPaths && sfPaths.length > 0) return sfPaths;
  }
  return resolveAboutPaths({ target: featureAbs, sf: null }) || [];
}

/** Resolve domain skills declared in the in-scope about.md(s) of a feature or epic dir. */
function resolveFeatureSkills(featureAbs, { project, fallbackProject = null, home = os.homedir() }) {
  const aboutPaths = inScopeAboutPaths(featureAbs);
  return resolveSkills({ aboutPaths, project, fallbackProject, home });
}

module.exports = {
  parseSkillsFromText,
  resolveAboutPaths,
  inScopeAboutPaths,
  resolveFeatureSkills,
  projectRootFromTarget,
  resolveSkills,
  renderInlineBodies,
  renderResolve,
  checkStage,
  checkDocument,
  main,
};

if (require.main === module) process.exit(main(process.argv));
