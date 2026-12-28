#!/usr/bin/env node
/**
 * build-setup.cjs — Create-or-checkout the branch a feature's about.md decided.
 *
 * Native port of build-setup.sh. Given a feature id or slug it resolves the
 * feature directory, reads (or derives) the branch, validates it, and then
 * creates or checks out that branch — in the working tree or in a worktree.
 *
 * Usage:
 *   node .codeadd/scripts/build-setup.cjs <FEATURE_ID|FEATURE_SLUG> [--worktree]
 *
 * Output (parseable, last non-hint line):
 *   BRANCH:<name> STATE:created|existing|current MODE:in-place|worktree [DERIVED:true] [WORKTREE:<path>]
 *
 * --worktree, when THIS run added the worktree, also prints lines BEFORE the
 * BRANCH: line (BRANCH: stays the last stdout line):
 *   DOCS=linked|missing  the new worktree's docs root, linked to the primary
 *                        checkout's docs worktree (a `DOCS_REASON=` line follows
 *                        a `missing`; the build goes on, the docs just are not there)
 *   COPIED=<dir>,<dir>   the installed directories copied in, in .gitignore order
 *   COPIED=none          nothing was copied (no ADD block, or nothing to carry)
 * It is never printed in in-place mode or on STATE:current, where the worktree
 * is left untouched.
 *
 * Exit codes (preserved):
 *   0 — success
 *   2 — feature dir not found / ambiguous / missing argument / the docs root is
 *       absent (DOCS_ROOT_MISSING)
 *   3 — invalid branch: format or slug != dirname (Hard Invariant)
 *   4 — no verifiable main branch
 *   5 — dirty tracked working tree (in-place mode, and only when a checkout will
 *       happen — already on the target branch is a resumed build and passes)
 *
 * MUTATION GUARDS. In-place mode refuses a working tree with tracked
 * modifications before it checks anything out; a tree that is already on the
 * target branch is left alone. Worktree mode skips that guard (it never
 * disturbs the current checkout). The feature docs are NOT copied into the new
 * worktree: they live in the docs root, which the new worktree gets as a link to
 * the primary checkout's — one copy of the docs, shared by every worktree.
 *
 * INSTALLED FRAMEWORK. `worktree add` brings tracked files only, and the
 * installed `.codeadd/` and the provider folders are gitignored, so a new
 * worktree starts without the commands the build is about to run. The script
 * copies them from the source checkout. Candidates are the directories in the
 * `# ADD - managed by code-addiction` block of its .gitignore — exactly what the
 * CLI installed; negations are dropped and `.codeadd/*` reads as `.codeadd`.
 * The gate is per file: only files git neither tracks nor already finds in the
 * new worktree are copied (git ls-files --others --ignored). Nothing is ever
 * overwritten, and a tracked file always arrives from the commit, not the copy.
 * The docs root is the one thing under `.codeadd` that is never copied — it is
 * linked, not carried.
 *
 * Dependencies: Node built-ins only, git on PATH, and the sibling
 * get-main-branch.cjs / get-branch-metadata.cjs helpers, plus the docs root
 * resolver and the docs branch module (`linkDocs`). No shell.
 */

'use strict';

const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const { discoverMainBranch } = require('./get-main-branch.cjs');
const { currentBranch, DOCS_BRANCH_TYPE } = require('./get-branch-metadata.cjs');
const { DOCS_ROOT, DOCS_LAYOUT, docsPath } = require('./docs-root.cjs');
const { linkDocs } = require('./docs-branch.cjs');
const { parseSkillsFromText, resolveAboutPaths, resolveSkills, renderResolve } = require('./feature-skills.cjs');

// The features folder as messages and the feature-dir contract print it: POSIX,
// relative to the repository top.
const FEATURES_DIR = `${DOCS_ROOT}/${DOCS_LAYOUT.features}`;

// The legacy ID-letter → branch type map.
const TYPE_BY_LETTER = {
  F: 'feature',
  H: 'hotfix',
  R: 'refactor',
  C: 'chore',
  D: DOCS_BRANCH_TYPE,
  P: 'perf',
  T: 'test',
};

const ID_ARG_RE = /^[0-9]{4}[A-Z]$/;
const BRANCH_RE = /^[a-z]+\/[0-9]{4}[A-Z]-[a-z0-9-]+$/;
const DIR_LETTER_RE = /^[0-9]{4}([A-Z])/;

/** One git invocation, shell-free; a spawn failure is a non-zero status. */
function git(cwd, args) {
  const res = spawnSync('git', args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
  return {
    status: res.status === null || res.status === undefined ? 1 : res.status,
    stdout: res.stdout || '',
    stderr: res.stderr || '',
  };
}

function isDirectory(p) {
  try {
    return fs.statSync(p).isDirectory();
  } catch (e) {
    return false;
  }
}

/** `git show-ref --verify --quiet refs/heads/<branch>`. */
function refExists(cwd, branch) {
  return git(cwd, ['show-ref', '--verify', '--quiet', `refs/heads/${branch}`]).status === 0;
}

/** Whether `.worktrees/<dirname>` is already a registered worktree. */
function worktreeRegistered(cwd, dirname) {
  const res = git(cwd, ['worktree', 'list', '--porcelain']);
  const escaped = dirname.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`^worktree .*/\\.worktrees/${escaped}$`);
  return res.stdout
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/\\/g, '/'))
    .some((line) => re.test(line));
}

/** Ensure `.worktrees/` is gitignored — the shell appended the line if absent. */
function ensureGitignore(cwd) {
  const ignorePath = path.join(cwd, '.gitignore');
  let content = '';
  if (fs.existsSync(ignorePath)) content = fs.readFileSync(ignorePath, 'utf8');
  if (!content.includes('.worktrees/')) fs.appendFileSync(ignorePath, '.worktrees/\n');
}

/**
 * The directories the CLI installed, read from the ADD-managed .gitignore block
 * of `cwd`. Negations and comments are dropped, `.codeadd/*` reads as
 * `.codeadd`, a trailing slash goes. No block means no candidates.
 */
function installedDirs(cwd) {
  let content = '';
  try {
    content = fs.readFileSync(path.join(cwd, '.gitignore'), 'utf8');
  } catch (e) {
    return [];
  }
  const dirs = [];
  let inBlock = false;
  for (const raw of content.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === '# ADD - managed by code-addiction') { inBlock = true; continue; }
    if (line === '# END ADD') break;
    if (!inBlock || line === '' || line.startsWith('#') || line.startsWith('!')) continue;
    const dir = line.replace(/\/\*$/, '').replace(/\/+$/, '');
    if (dir === '' || /[*?[]/.test(dir) || dir.startsWith('/') || dir.includes('..')) continue;
    if (!dirs.includes(dir)) dirs.push(dir);
  }
  return dirs;
}

/**
 * Copy the installed framework into a worktree this run just added. Returns
 * the directories that received at least one file, in candidate order.
 */
function copyInstalled(cwd, wtAbs) {
  const copied = [];
  for (const dir of installedDirs(cwd)) {
    if (!isDirectory(path.join(cwd, dir))) continue;
    const listed = git(cwd, ['ls-files', '-z', '--others', '--ignored', '--exclude-standard', '--', dir]);
    if (listed.status !== 0) continue;
    let count = 0;
    for (const rel of listed.stdout.split('\0').filter((p) => p !== '')) {
      // The docs root is linked into a new worktree, never copied (D8).
      const posixRel = rel.replace(/\\/g, '/');
      if (posixRel === DOCS_ROOT || posixRel.startsWith(`${DOCS_ROOT}/`)) continue;
      const dest = path.join(wtAbs, rel);
      if (fs.existsSync(dest)) continue;
      try {
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.copyFileSync(path.join(cwd, rel), dest, fs.constants.COPYFILE_EXCL);
        count += 1;
      } catch (e) {
        // A file that cannot be copied is left out; the rest still go.
      }
    }
    if (count > 0) copied.push(dir);
  }
  return copied;
}

function parseArgs(argv) {
  let featureArg = '';
  let worktree = false;
  for (const arg of argv) {
    if (arg === '--worktree') worktree = true;
    else featureArg = arg;
  }
  return { featureArg, worktree };
}

/**
 * Resolve the feature directory (relative, forward slashes) from an id glob or
 * an exact slug, inside the docs root. Returns `{ ok: true, featureDir, dirname,
 * featureAbs }` or `{ ok: false, code }` after writing the diagnostic. An absent
 * docs root is its own explicit failure (exit 2).
 */
function resolveFeature(cwd, featureArg) {
  let baseAbs;
  try {
    baseAbs = docsPath(cwd, DOCS_LAYOUT.features);
  } catch (e) {
    if (e && e.code === 'DOCS_ROOT_MISSING') {
      process.stderr.write(`ERROR: ${e.message}\n`);
      return { ok: false, code: 2 };
    }
    throw e;
  }
  if (ID_ARG_RE.test(featureArg)) {
    let names = [];
    try {
      names = fs
        .readdirSync(baseAbs)
        .filter((name) => name.startsWith(`${featureArg}-`))
        .sort();
    } catch (e) {
      names = [];
    }
    if (names.length === 0) {
      process.stderr.write(
        `ERROR: no feature docs match '${featureArg}' (${FEATURES_DIR}/${featureArg}-*).\n`,
      );
      return { ok: false, code: 2 };
    }
    if (names.length > 1) {
      process.stderr.write(`ERROR: ambiguous ID '${featureArg}' matches multiple dirs:\n`);
      for (const name of names) process.stderr.write(`  ${FEATURES_DIR}/${name}\n`);
      return { ok: false, code: 2 };
    }
    return { ok: true, featureDir: `${FEATURES_DIR}/${names[0]}`, dirname: names[0], featureAbs: path.join(baseAbs, names[0]) };
  }

  const featureDir = `${FEATURES_DIR}/${featureArg}`;
  if (!isDirectory(path.join(baseAbs, featureArg))) {
    process.stderr.write(`ERROR: feature docs not found: ${featureDir}.\n`);
    return { ok: false, code: 2 };
  }
  return { ok: true, featureDir, dirname: featureArg, featureAbs: path.join(baseAbs, featureArg) };
}

/** Read `branch:` from about.md frontmatter, or '' when absent. */
function readBranchFromAbout(aboutPath) {
  if (!fs.existsSync(aboutPath)) return '';
  const content = fs.readFileSync(aboutPath, 'utf8');
  for (const line of content.split(/\r?\n/)) {
    if (line.startsWith('branch:')) return line.slice('branch:'.length).replace(/^[ \t]*/, '');
  }
  return '';
}

/** First `in_progress` (else `pending`) subfeature ID from an epic.md table, or ''. */
function activeEpicSubfeature(epicMdPath) {
  if (!fs.existsSync(epicMdPath)) return '';
  const content = fs.readFileSync(epicMdPath, 'utf8');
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

/** Resolve in-scope about.md path(s) for a feature or epic dir. */
function inScopeAboutPaths(featureAbs) {
  const mainAbout = path.join(featureAbs, 'about.md');
  if (fs.existsSync(mainAbout) && parseSkillsFromText(fs.readFileSync(mainAbout, 'utf8')).length > 0) {
    return [mainAbout];
  }
  const sf = activeEpicSubfeature(path.join(featureAbs, 'epic.md'));
  if (sf) {
    const sfPaths = resolveAboutPaths({ target: featureAbs, sf });
    if (sfPaths && sfPaths.length > 0) return sfPaths;
  }
  return resolveAboutPaths({ target: featureAbs, sf: null }) || [];
}

/** Resolve domain skills declared in the feature's in-scope about.md(s). */
function resolveFeatureSkills(featureAbs, targetProject, primaryCwd, worktree) {
  const aboutPaths = inScopeAboutPaths(featureAbs);
  return resolveSkills({
    aboutPaths,
    project: targetProject,
    fallbackProject: worktree ? primaryCwd : null,
  });
}

/**
 * Run the entry. argv is the argument list after the node/script pair.
 *
 * @returns {number} process exit code
 */
function main(argv = process.argv.slice(2)) {
  const cwd = process.cwd();
  const { featureArg, worktree } = parseArgs(argv);

  if (featureArg === '') {
    process.stderr.write('ERROR: missing <FEATURE_ID|FEATURE_SLUG> argument.\n');
    return 2;
  }

  const resolved = resolveFeature(cwd, featureArg);
  if (!resolved.ok) return resolved.code;
  const { dirname, featureAbs } = resolved;

  // --- 2. Read branch: from about.md (legacy fallback if absent) ---
  let branch = readBranchFromAbout(path.join(featureAbs, 'about.md'));
  let derived = false;

  if (branch === '') {
    const match = DIR_LETTER_RE.exec(dirname);
    const type = match ? TYPE_BY_LETTER[match[1]] : undefined;
    if (!type) {
      process.stderr.write(
        `ERROR: cannot derive branch type from dir '${dirname}' (no valid ID letter).\n`,
      );
      return 3;
    }
    branch = `${type}/${dirname}`;
    derived = true;
  }

  // --- 3. Validate format + Hard Invariant (slug == dirname) ---
  if (!BRANCH_RE.test(branch)) {
    process.stderr.write(
      `ERROR: invalid branch value '${branch}' (expected [type]/[NNNN][L]-[slug]).\n`,
    );
    return 3;
  }

  const branchSlug = branch.slice(branch.indexOf('/') + 1);
  if (branchSlug !== dirname) {
    process.stderr.write(
      `ERROR: branch slug '${branchSlug}' != docs dir '${dirname}' (Hard Invariant).\n`,
    );
    return 3;
  }

  // --- 4. Resolve base (local main ref; no network) ---
  const mainProbe = discoverMainBranch(cwd);
  if (!mainProbe.ok) {
    process.stderr.write('ERROR: no verifiable main branch (main/master absent).\n');
    return 4;
  }
  const mainBranch = mainProbe.branch;

  const current = currentBranch(cwd);

  // --- 5. Dirty-tree guard (in-place mode only; untracked allowed) ---
  if (!worktree && current !== branch) {
    const status = git(cwd, ['status', '--porcelain']);
    const dirty = status.stdout
      .split(/\r?\n/)
      .filter((line) => line.length > 0 && !line.startsWith('??'));
    if (dirty.length > 0) {
      process.stderr.write('ERROR: working tree has tracked modifications (commit or stash first):\n');
      for (const line of dirty) process.stderr.write(`${line}\n`);
      return 5;
    }
  }

  // --- 6/7. Create-or-checkout (idempotent) ---
  let mode;
  let state;
  let wtPath = '';
  let wtAbs = '';
  let copied = null;
  let docsLink = null;

  if (!worktree) {
    mode = 'in-place';
    if (current === branch) {
      state = 'current';
    } else if (refExists(cwd, branch)) {
      const result = git(cwd, ['checkout', '-q', branch]);
      if (result.status !== 0) { process.stderr.write(result.stderr); return result.status || 1; }
      state = 'existing';
    } else {
      const result = git(cwd, ['checkout', '-q', '-b', branch, mainBranch]);
      if (result.status !== 0) { process.stderr.write(result.stderr); return result.status || 1; }
      state = 'created';
    }
  } else {
    mode = 'worktree';
    wtPath = `.worktrees/${dirname}`;

    ensureGitignore(cwd);

    if (worktreeRegistered(cwd, dirname)) {
      state = 'current';
    } else {
      if (refExists(cwd, branch)) {
        const result = git(cwd, ['worktree', 'add', '-q', wtPath, branch]);
        if (result.status !== 0) { process.stderr.write(result.stderr); return result.status || 1; }
        state = 'existing';
      } else {
        const result = git(cwd, ['worktree', 'add', '-q', '-b', branch, wtPath, mainBranch]);
        if (result.status !== 0) { process.stderr.write(result.stderr); return result.status || 1; }
        state = 'created';
      }
      // The docs root is not in the commit: link it to the primary checkout's.
      docsLink = linkDocs(path.resolve(cwd, wtPath), cwd);
      // The installed framework is gitignored, so it does not follow either.
      copied = copyInstalled(cwd, path.resolve(cwd, wtPath));
    }

    wtAbs = path.resolve(cwd, wtPath);
  }

  // --- 8. Output ---
  if (docsLink !== null) {
    process.stdout.write(`DOCS=${docsLink.status}\n`);
    if (docsLink.reason) process.stdout.write(`DOCS_REASON=${String(docsLink.reason).split('\n')[0]}\n`);
  }
  if (copied !== null) process.stdout.write(`COPIED=${copied.length > 0 ? copied.join(',') : 'none'}\n`);
  let out = `BRANCH:${branch} STATE:${state} MODE:${mode}`;
  if (derived) out += ' DERIVED:true';
  if (worktree) out += ` WORKTREE:${wtAbs}`;
  process.stdout.write(`${out}\n`);

  const skillRes = resolveFeatureSkills(featureAbs, worktree ? wtAbs : cwd, cwd, worktree);
  if (skillRes.installed.length > 0) {
    process.stdout.write(`${renderResolve(skillRes)}\n`);
  } else {
    for (const n of skillRes.notices) {
      process.stdout.write(`SKILL_NOTICE=${n}\n`);
    }
  }

  if (worktree) {
    process.stderr.write(
      `→ Open ${wtPath} in your editor (same window — it is in-repo) and run one Claude session per worktree.\n`,
    );
  }

  return 0;
}

module.exports = {
  FEATURES_DIR,
  TYPE_BY_LETTER,
  git,
  refExists,
  worktreeRegistered,
  ensureGitignore,
  installedDirs,
  copyInstalled,
  parseArgs,
  resolveFeature,
  readBranchFromAbout,
  main,
};

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2));
}
