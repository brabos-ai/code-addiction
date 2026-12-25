import fs from 'node:fs';
import path from 'node:path';
import { intro, outro, log } from '@clack/prompts';
import { readManifest, saveManifest } from './injection-core.js';
import { resolveSelected } from './providers.js';
import { parse as parseYaml } from 'yaml';
import { docsRootOf } from './docs-root.js';
import { shouldPreserve } from './release-copy.js';
import { isPluginDetected, loadCatalog, LEGACY_PLUGIN_SKILLS } from './plugins.js';
import { unregisterLegacy, LEGACY_MCP_CONFIG } from './mcp-registration.js';

/**
 * Files that releases up to v0.7.1 shipped and v0.7.2+ does not.
 *
 * EXPLICIT PATHS ONLY — never a glob. A pattern would be shorter and would
 * still pass the tests, and would also delete files nobody authorised. Each
 * entry is resolved against `.codeadd/` and against every installed provider
 * dir, and is relative to those roots.
 */
export const LEGACY_ORPHANS = ['skills/add-skill-creator/render-graphs.js'];

/**
 * Remove the legacy orphans from every root this project installed into.
 *
 * This exists because the declarative manifest diff cannot reach them. A
 * project that ran `install` (rather than `update`) had its `manifest.files`
 * overwritten with the new list, so a file dropped by that release is on disk
 * and absent from the record — invisible to every future diff, forever. The
 * install-path prune fixes that going forward; it cannot see backwards.
 *
 * @param {{cwd: string, providers: {dest: string}[]}} ctx
 * @returns {{changes: string[]}}
 */
function pruneLegacyOrphans(ctx) {
  const roots = ['.codeadd', ...ctx.providers.map((p) => p.dest)];
  const changes = [];

  for (const root of roots) {
    for (const rel of LEGACY_ORPHANS) {
      const full = path.join(ctx.cwd, root, rel);
      if (!fs.existsSync(full)) continue;
      fs.unlinkSync(full);
      // The verb travels with the change. The reporter is neutral by F16, so a
      // change that does not say what happened to it reads as a bare path.
      changes.push(`removed ${root}/${rel}`);
    }
  }

  return { changes };
}


// ---------------------------------------------------------------------------
// 0002 — harvest the relationships a brownfield project already wrote
// ---------------------------------------------------------------------------

/**
 * The closed vocabulary, per the document format. `links_to` is the only type
 * this migration authors from a body reference or a `related:` id: those two
 * mean "connected" and neither knows why, and writing a guessed `depends_on`
 * would be worse than admitting the gap.
 */
const HARVEST_TYPES = { docRef: 'links_to', related: 'links_to', followUp: 'links_to' };

/**
 * Frontmatter, read with a REAL YAML parser.
 *
 * `cli/src` had none before this migration, and a hand-rolled reader over
 * user-authored YAML is the shortcut that mangles somebody's multi-line value.
 * This runs unattended inside `codeadd update`, so it gets the parser.
 *
 * A file this cannot parse is SKIPPED, never guessed at and never rewritten.
 */
export function readFrontmatter(content) {
  if (!content.startsWith('---')) return null;
  const end = content.indexOf('\n---', 3);
  if (end === -1) return null;
  try {
    const parsed = parseYaml(content.slice(content.indexOf('\n') + 1, end + 1));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

/** The body of one H2 section, or '' when absent. */
export function sectionBody(content, heading) {
  const re = new RegExp(`^## ${heading}\\s*$`, 'm');
  const match = re.exec(content);
  if (!match) return '';
  const rest = content.slice(match.index + match[0].length);
  const next = rest.search(/^## /m);
  return (next === -1 ? rest : rest.slice(0, next)).trim();
}

/** Every `{{doc:ID}}` in the body, with the sentence around it as its reason. */
function docRefsWithReason(content) {
  const body = content.replace(/^---[\s\S]*?\n---\n/, '');
  const out = [];
  for (const match of body.matchAll(/\{\{doc:([^}]+)\}\}/g)) {
    const before = body.slice(0, match.index);
    // THE BOUNDARY IS A TERMINATOR FOLLOWED BY ANY WHITESPACE, newline
    // included. Matching '. ' alone swallows every earlier sentence of a
    // paragraph that wraps — which an extractive document always does — and the
    // reason then carries three sentences and names the wrong document.
    const boundary = [...before.matchAll(/[.!?]\s/g)].pop();
    const start = Math.max(
      boundary ? boundary.index + boundary[0].length : 0,
      before.lastIndexOf('\n\n') + 2,
      0,
    );
    const after = body.slice(match.index);
    const stop = after.search(/[.!?](\s|$)/);
    const sentence = (before.slice(start) + (stop === -1 ? after : after.slice(0, stop + 1)))
      .replace(/\s+/g, ' ')
      .replace(/^[-*\s]+/, '')
      .trim();
    out.push({ id: match[1].trim(), why: sentence || null });
  }
  return out;
}

/** The ids a `## Relations` section points at, whatever the type. */
function parseRelationsOf(content) {
  const body = sectionBody(content, 'Relations');
  return { relations: [...body.matchAll(/\[\[([^\]]+)\]\]/g)].map((m) => m[1].trim()) };
}

/** Ids already declared in a `## Relations` section, so a re-run adds nothing. */
function declaredTargets(content) {
  const body = sectionBody(content, 'Relations');
  return new Set([...body.matchAll(/\[\[([^\]]+)\]\]/g)].map((m) => m[1].trim()));
}

/** One relation line, with its reason when the source carried one. */
function relationLine(type, id, why) {
  // The em dash is the format's separator. A `why` carrying a newline would
  // break the one-line grammar, so it is flattened rather than dropped.
  const reason = why ? ` — ${why.replace(/\s+/g, ' ').trim()}` : '';
  return `- ${type} [[${id}]]${reason}`;
}

/**
 * Append lines to `## Relations`, creating the section when it is absent.
 *
 * ⛔ ADDITIVE ONLY. It never deletes and never rewrites a line the user wrote.
 * That single rule is what makes a partial failure harmless, makes idempotency
 * trivial, and makes it safe to run unattended. The section is appended at the
 * END of the document when absent, because inserting it between two existing
 * sections would move lines somebody else wrote.
 */
function appendRelations(content, lines) {
  if (lines.length === 0) return content;
  const heading = /^## Relations\s*$/m.exec(content);
  if (!heading) {
    const tail = content.endsWith('\n') ? '' : '\n';
    return `${content}${tail}\n## Relations\n${lines.join('\n')}\n`;
  }
  const rest = content.slice(heading.index + heading[0].length);
  const next = rest.search(/^## /m);
  const sectionEnd = heading.index + heading[0].length + (next === -1 ? rest.length : next);
  const head = content.slice(0, sectionEnd).replace(/\s+$/, '');
  return `${head}\n${lines.join('\n')}\n${next === -1 ? '' : '\n'}${content.slice(sectionEnd)}`;
}

/**
 * Harvest the relationships a project already wrote, into the format that reads
 * them.
 *
 * WHAT IT SCANS, AND HOW IT TELLS ONE DOCUMENT FROM ANOTHER: it walks the docs root
 * and reads the FRONTMATTER of each `.md` to decide what the file is. A
 * recognised `type:` key means codeadd wrote it; no `type:` key means the file
 * belongs to the user and is skipped and reported. That is the rule that
 * survives a tree holding the user's own material beside codeadd's,
 * which is what every real installation looks like. A path glob would need an
 * exclusion list somebody maintains forever.
 *
 * Once a file is eligible, its BODY is read too — three of the five sources
 * live there. "Reads only frontmatter" governs the eligibility check, not the
 * harvest.
 *
 * THIS IS THE REGISTRY'S FIRST MIGRATION TO TOUCH USER-AUTHORED FILES, which is
 * why the glob, the type detection and the additive-only rule are stated here
 * rather than left to whoever reads this next.
 *
 * IT DOES NOT COMMIT. It leaves the working tree dirty and reports the file
 * count. Reviewing that diff is the judgement the CLI cannot make.
 *
 * @param {{cwd: string}} ctx
 */
function harvestRelations(ctx) {
  const docsRoot = docsRootOf(ctx.cwd);
  const changes = [];
  const notes = [];
  const unresolved = [];
  const failed = [];
  const harvest = { docRefs: 0, related: 0, followUps: 0, superseded: 0 };
  let skipped = 0;

  if (!fs.existsSync(docsRoot)) return { changes, notes, unresolved, harvest, skipped, failed };

  // --- pass 1: what exists, and what kind of thing each file is -------------
  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.md')) files.push(full);
    }
  };
  walk(docsRoot);

  const byId = new Map();
  const eligible = [];
  for (const full of files.sort()) {
    let content;
    try {
      content = fs.readFileSync(full, 'utf8');
    } catch (err) {
      failed.push({ path: path.relative(ctx.cwd, full), error: err.message });
      continue;
    }
    const frontmatter = readFrontmatter(content);
    if (!frontmatter || !frontmatter.type) {
      skipped += 1;
      continue;
    }
    const record = { full, rel: path.relative(ctx.cwd, full), content, frontmatter };
    eligible.push(record);
    // An id resolves against the documents ON DISK rather than through a
    // reordering rule: the legacy lists mix `F0042` with `PRD0009` and only
    // work-type letters have a suffix form. The filesystem answers it, so there
    // is no rule to get wrong.
    if (frontmatter.id && !byId.has(String(frontmatter.id))) byId.set(String(frontmatter.id), record);
  }

  // ⛔ NOT `endsWith('-about')`. That was a SECOND suffix test, invisible to the
  //    artefact graph because this file is not an artefact, and it survived the
  //    rename: against renamed documents it matched nothing and the harvest
  //    became a permanent silent no-op — in the lost-ledger case this file
  //    handles explicitly, on a project that had already migrated.
  const WORK_ITEM_TYPES = new Set(['feature', 'hotfix', ...Object.keys(RETIRED_TYPE_NAMES)]);
  const isWorkItem = (r) => WORK_ITEM_TYPES.has(String(r.frontmatter.type));
  const workItems = eligible.filter(isWorkItem);
  const nodeIds = new Set(workItems.map((r) => String(r.frontmatter.id)));

  // --- pass 2: harvest, per work item --------------------------------------
  for (const item of workItems) {
    const id = String(item.frontmatter.id);
    const already = declaredTargets(item.content);
    // ONE LINE PER TARGET, AND THE BEST SOURCE WINS RATHER THAN THE FIRST.
    // Several sources can name the same document and only some carry a reason:
    // a `related:` id knows nothing, while a Follow-up sentence is the `why`
    // the format wants. Emitting on first sight would let the poorest source
    // beat the richest purely on the order they happen to be read in.
    const candidates = new Map();

    const add = (type, targetId, why, counter) => {
      const target = String(targetId).trim();
      if (!target || target === id) return;
      if (!nodeIds.has(target)) {
        // An id resolving to no work item produces NO line and is reported.
        if (!unresolved.some((u) => u.from === id && u.id === target)) {
          unresolved.push({ from: id, id: target });
        }
        return;
      }
      harvest[counter] += 1;
      if (already.has(target)) return;
      // `superseded_by` is COUNTED AND NOT WRITTEN. It is already the status
      // edge it needs to be, in frontmatter, and the indexer reads it straight
      // from there — duplicating it into `## Relations` would put a type
      // outside the closed vocabulary into a section the schema gate rejects.
      if (type === null) return;
      const current = candidates.get(target);
      // A reason outranks no reason; otherwise the first one stands.
      const better = !current || (!current.why && why);
      if (better) candidates.set(target, { type, why });
    };

    // Sources that live in the work item's own document.
    for (const ref of docRefsWithReason(item.content)) {
      add(HARVEST_TYPES.docRef, ref.id, ref.why, 'docRefs');
    }
    const related = item.frontmatter.related;
    if (Array.isArray(related)) {
      for (const target of related) add(HARVEST_TYPES.related, target, null, 'related');
    }
    if (item.frontmatter.superseded_by) {
      add(null, item.frontmatter.superseded_by, null, 'superseded');
    }

    // Sources that live in an attachment, attributed to this work item.
    //
    // BOTH LAYOUTS, per design decision 30. A sibling in the same directory
    // belongs to this item; so does an attachment anywhere that names this item
    // in its own `## Relations` or `related:` — which is how a
    // `changelog/CHG[NNNN].md` reaches the work item it delivered, having
    // no *-about sibling of its own.
    const dir = path.dirname(item.full);
    const belongsToItem = (sibling) => {
      if (path.dirname(sibling.full) === dir) return true;
      const { relations } = parseRelationsOf(sibling.content);
      if (relations.some((r) => r === id)) return true;
      const related = sibling.frontmatter.related;
      return Array.isArray(related) && related.some((r) => String(r).trim() === id);
    };
    for (const sibling of eligible) {
      if (sibling === item || isWorkItem(sibling) || !belongsToItem(sibling)) continue;

      const followUps = sectionBody(sibling.content, 'Follow-ups');
      if (followUps) {
        for (const line of followUps.split('\n')) {
          for (const ref of docRefsWithReason(line)) {
            add(HARVEST_TYPES.followUp, ref.id, ref.why, 'followUps');
          }
        }
      }

    }

    const lines = [...candidates.entries()].map(([target, pick]) =>
      relationLine(pick.type, target, pick.why),
    );
    if (lines.length === 0) continue;
    const next = appendRelations(item.content, lines);
    if (next === item.content) continue;
    try {
      fs.writeFileSync(item.full, next, 'utf8');
      changes.push(`updated ${item.rel.replace(/\\/g, '/')} (+${lines.length} relation)`);
    } catch (err) {
      failed.push({ path: item.rel, error: err.message });
    }
  }

  // THE REPORT IS WHAT MAKES THE DIFF REVIEWABLE. Reviewing it is the judgement
  // the CLI cannot make, and a user cannot review what they were not told.
  const recovered = Object.entries(harvest)
    .filter(([, count]) => count > 0)
    .map(([source, count]) => `${source} ${count}`)
    .join(', ');
  if (recovered) notes.push(`harvested ${recovered}`);
  if (skipped > 0) {
    notes.push(`skipped ${skipped} file(s) carrying no type: key — those are yours, not codeadd's`);
  }
  for (const item of unresolved) {
    notes.push(`unresolved: ${item.from} names ${item.id}, which resolves to no work item — no line written`);
  }

  return { changes, notes, unresolved, harvest, skipped, failed };
}

/**
 * The ordered migration registry.
 *
 * A migration is `{ id, description, run(ctx) }` where ctx is `{ cwd, providers }`.
 * `run` must be idempotent: it is recorded once, but a project whose ledger was
 * lost will run it again, and that must be harmless.
 */
/**
 * The type names a document carried before the type registry existed.
 *
 * ⛔ THIS IS THE ONLY PLACE A RETIRED NAME SURVIVES, and it survives as a
 *    MIGRATION INPUT, never as something a reader consults. `mcp/types.mjs`
 *    declares what a type is; this map declares what a type WAS, for exactly
 *    one pass over a project written before the rename.
 */
const RETIRED_TYPE_NAMES = {
  'feature-about': 'feature',
  'hotfix-about': 'hotfix',
};

/**
 * The id a wiki page answered by before identity was declared.
 *
 * `mcp/corpora.mjs` derived this from the path and no longer does — identity is
 * a declared `id:`. The transform lives here because this migration is its only
 * remaining user; `cli/tests/mcp-document-model.test.js` L3.2 pins the two
 * together by asserting no query result changes after 0003 runs.
 */
function wikiIdFromPath(relPath) {
  const posix = relPath.replace(/\\/g, '/');
  const marker = '.codeadd/wiki/';
  const after = posix.slice(posix.indexOf(marker) + marker.length);
  return `wiki/${after.replace(/\.md$/, '')}`;
}

/**
 * Rewrite the retired type names, and write each wiki page the id it already
 * answered by.
 *
 * ⛔ TARGETED LINE SUBSTITUTION, NEVER A YAML ROUND-TRIP. Parsing the
 *    frontmatter and re-serialising it would leave every body byte-identical
 *    and still reorder keys, drop comments and renormalise quotes on every
 *    other field — passing the body check while rewriting the user's file. Only
 *    the `type:` line is replaced, and `id:` is inserted as one new line.
 *
 * Additive and non-destructive like 0002: it never deletes a file, never
 * commits, and reports every document it could not read instead of skipping it.
 */
function retireAboutSuffix(ctx) {
  const changes = [];
  const notes = [];
  const failed = [];

  const roots = [docsRootOf(ctx.cwd), path.join(ctx.cwd, '.codeadd', 'wiki')];
  const files = [];
  const walk = (dir) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.md')) files.push(full);
    }
  };
  for (const r of roots) walk(r);

  let renamed = 0;
  let identified = 0;

  for (const full of files.sort()) {
    const rel = path.relative(ctx.cwd, full).replace(/\\/g, '/');
    let content;
    try {
      content = fs.readFileSync(full, 'utf8');
    } catch (err) {
      failed.push({ path: rel, error: err.message });
      continue;
    }

    const frontmatter = readFrontmatter(content);
    if (!frontmatter) {
      // A `---` opener that does not parse is REPORTED, never passed over. A
      // document codeadd cannot read is the one most likely to need the rename.
      if (/^---\s*$/.test((content.split('\n')[0] ?? '').trim())) {
        failed.push({ path: rel, error: 'frontmatter present but unreadable' });
      }
      continue;
    }

    let next = content;
    const type = frontmatter.type ? String(frontmatter.type) : null;

    if (type && RETIRED_TYPE_NAMES[type]) {
      next = next.replace(new RegExp(`^type: ${type}[ \t]*$`, 'm'), `type: ${RETIRED_TYPE_NAMES[type]}`);
      renamed += 1;
      changes.push(`${rel}: type ${type} -> ${RETIRED_TYPE_NAMES[type]}`);
    }

    if (rel.includes('.codeadd/wiki/') && type && !frontmatter.id) {
      const id = wikiIdFromPath(rel);
      // Inserted directly after the opening `---`, so every existing key keeps
      // its line, its order and its spelling.
      next = next.replace(/^---\r?\n/, (m) => `${m}id: ${id}\n`);
      identified += 1;
      changes.push(`${rel}: id ${id} written from its path`);
    }

    if (next !== content) fs.writeFileSync(full, next, 'utf8');
  }

  if (renamed) notes.push(`renamed ${renamed} retired type value(s)`);
  if (identified) notes.push(`wrote ${identified} wiki page id(s) from their path`);
  for (const f of failed) notes.push(`could not read ${f.path}: ${f.error}`);

  return { changes, notes, failed };
}

// 0005 is not in this registry: its body moved to `docs-migrate.js`, which runs it as the first
// step of `codeadd docs migrate`. An id already recorded in a manifest's ledger stays harmless.

// ---------------------------------------------------------------------------
// 0006 — the board feature is retired; the user's board data is left where it is
// ---------------------------------------------------------------------------

/** The one note a project with a board.json gets. It says where the data stays. */
const RETIRE_BOARD_NOTE =
  'the board was removed from the framework; your data is untouched on the `board` branch and in ~/.codeadd/<key>/board/. ' +
  'Move it to your tracker, then you may delete .codeadd/board.json, the `board` branch and the clone';

/**
 * Take the retired `board` flag out of the manifest.
 *
 * It touches the manifest and nothing else. It never deletes `.codeadd/board.json`, the `board`
 * branch or the clone: that is the user's data, and the note says where it is. It does not rewrite
 * slots either — `update` runs migrations before it re-applies features, which re-renders every
 * command from the new baseline, where the board slots no longer exist.
 *
 * @param {{cwd: string}} ctx
 * @returns {{changes: string[], notes: string[]}}
 */
export function retireBoard(ctx) {
  const changes = [];
  const notes = [];
  const manifest = readManifest(ctx.cwd);
  if (manifest && manifest.features && Object.prototype.hasOwnProperty.call(manifest.features, 'board')) {
    delete manifest.features.board;
    saveManifest(ctx.cwd, manifest);
    changes.push('removed the retired board feature from .codeadd/manifest.json');
  }
  if (fs.existsSync(path.join(ctx.cwd, '.codeadd', 'board.json'))) notes.push(RETIRE_BOARD_NOTE);
  return { changes, notes };
}

// ---------------------------------------------------------------------------
// 0007 (superseded) and 0008 — the retired QA key leaves both settings files
// ---------------------------------------------------------------------------

const SETTINGS_REL = '.codeadd/settings.json';
const LOCAL_SETTINGS_REL = '.codeadd/settings.local.json';

function readJsonObject(file, label) {
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    throw new Error(`${label} is not valid JSON — left untouched`);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`${label} is not a JSON object — left untouched`);
  }
  return parsed;
}

/**
 * Superseded by 0008 — a no-op. It keeps its id because projects' ledgers already record it.
 *
 * @returns {{changes: string[], notes: string[], warnings: string[]}}
 */
export function supersededByRemoval() {
  return { changes: [], notes: [], warnings: [] };
}

// retired-qa-key:begin
// The only region of framwork/.codeadd/ and cli/src/ allowed to name the retired QA key.
// cli/tests/qa-retired-key.test.js reads these markers.

const RETIRED_QA_KEYS = ['authSeed'];

/**
 * Delete the retired QA key from a `qa` object.
 *
 * @param {unknown} qa  the `qa` section of a settings file
 * @returns {{qa: object | undefined, dropped: boolean}}  `qa` is undefined when it became empty
 */
export function dropRetiredQaKeys(qa) {
  if (!qa || typeof qa !== 'object' || Array.isArray(qa)) return { qa: qa === null ? undefined : qa, dropped: false };
  const next = { ...qa };
  let dropped = false;
  for (const key of RETIRED_QA_KEYS) {
    if (Object.prototype.hasOwnProperty.call(next, key)) {
      delete next[key];
      dropped = true;
    }
  }
  if (!dropped) return { qa, dropped: false };
  return { qa: Object.keys(next).length === 0 ? undefined : next, dropped: true };
}

/**
 * Remove the retired QA key from `.codeadd/settings.json` and `.codeadd/settings.local.json`.
 *
 * Both files are parsed before either is written, so an unparsable one leaves both untouched
 * (the migration throws, the runner reports it and the next update retries). The value is
 * never put in `changes`, `notes` or `warnings`: all three are printed.
 *
 * @param {{cwd: string}} ctx
 * @returns {{changes: string[], notes: string[], warnings: string[]}}
 */
export function removeRetiredQaKeys(ctx) {
  const changes = [];
  const notes = [];
  const warnings = [];
  const targets = [];
  for (const rel of [SETTINGS_REL, LOCAL_SETTINGS_REL]) {
    const file = path.join(ctx.cwd, rel);
    if (!fs.existsSync(file)) continue;
    const parsed = readJsonObject(file, rel);
    const { qa, dropped } = dropRetiredQaKeys(parsed.qa);
    if (dropped) targets.push({ rel, file, parsed, qa });
  }
  if (targets.length === 0) return { changes, notes, warnings };

  for (const { rel, file, parsed, qa } of targets) {
    if (qa === undefined) delete parsed.qa;
    else parsed.qa = qa;
    fs.writeFileSync(file, JSON.stringify(parsed, null, 2) + '\n', 'utf8');
    changes.push(`removed the retired QA key from ${rel}`);
  }
  warnings.push(
    'BREAKING: the QA configuration changed. The retired QA sign-in hint is gone, with no fallback. ' +
      'Rerun /add-qa-setup: it studies your project and generates a tracked seed in .codeadd/qa/.'
  );
  if (targets.some((t) => t.rel === SETTINGS_REL)) {
    warnings.push(
      `The retired key sat in ${SETTINGS_REL}, which is committed. If it held a credential, git history keeps it — rotate it.`
    );
  }
  return { changes, notes, warnings };
}
// retired-qa-key:end

// ---------------------------------------------------------------------------
// 0009 — Antigravity moves from the legacy .agent/ root to the native .agents/
// ---------------------------------------------------------------------------

const LEGACY_ANTIGRAV_ROOT = '.agent';

/** Whether `dir` holds at least one `.md` file, directly. */
function holdsMarkdown(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true }).some((e) => e.isFile() && e.name.endsWith('.md'));
  } catch {
    return false;
  }
}

/**
 * Whether `full` is a real path inside the legacy root — resolved, with every
 * symlink on the way followed. A manifest entry such as `.agent/../x`, or a
 * `.agent/skills` link into a shared directory, passes a prefix test and still
 * lands outside `.agent/`; only the resolved path says where a delete would hit.
 */
function insideLegacyRoot(legacy, full) {
  try {
    const root = fs.realpathSync(legacy);
    const parent = fs.realpathSync(path.dirname(full));
    return parent === root || parent.startsWith(root + path.sep);
  } catch {
    return false;
  }
}

/** Remove empty directories under `dir`, deepest first. Real directories only — a link is never followed. */
function pruneEmptyUnder(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) pruneEmptyUnder(path.join(dir, entry.name));
  }
  if (fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
}

/**
 * Finish moving an Antigravity install from `.agent/` to `.agents/`.
 *
 * `update` already removed the manifest files the new release no longer writes, and
 * `pruneObsolete` walks up emptied directories. What the manifest diff cannot reach is
 * handled here: the legacy MCP entry, plugin skills (copied outside the manifest) and the
 * emptied `.agent/` tree. Everything deleted is either manifest-listed, a catalog plugin
 * skill, or the one `codeadd-docs` key — never a path outside `.agent/`, never a user file.
 *
 * Runs only for a project that selected antigrav; otherwise a no-op the runner records.
 * Throws while the native tree is missing so `migrate` on an un-updated project cannot
 * delete `.agent/` with nothing in its place — the runner reports it and retries.
 *
 * @param {{cwd: string, providers: {key: string}[]}} ctx
 * @returns {{changes: string[]}}
 */
export function moveAntigravToNativeRoot(ctx) {
  const changes = [];
  if (!ctx.providers.some((p) => p.key === 'antigrav')) return { changes };

  if (!holdsMarkdown(path.join(ctx.cwd, '.agents', 'agents'))) {
    throw new Error('Antigravity native tree not installed (.agents/agents/ holds no .md) — run `codeadd update` first');
  }

  const legacy = path.join(ctx.cwd, LEGACY_ANTIGRAV_ROOT);

  // 2. manifest-owned files still on disk. On the update path the OLD manifest is still on
  // disk here (runMigrations runs before writeManifest).
  const manifest = readManifest(ctx.cwd);
  let removedFiles = 0;
  const listed = Array.isArray(manifest?.files) ? manifest.files : [];
  for (const rel of listed) {
    if (typeof rel !== 'string' || !rel.startsWith(`${LEGACY_ANTIGRAV_ROOT}/`) || shouldPreserve(rel)) continue;
    const full = path.join(ctx.cwd, rel);
    // Files only: an entry naming a directory is not ours to remove.
    let stat;
    try {
      stat = fs.lstatSync(full);
    } catch {
      continue;
    }
    if (stat.isDirectory() || !insideLegacyRoot(legacy, full)) continue;
    fs.rmSync(full, { force: true });
    removedFiles++;
  }
  if (removedFiles > 0) changes.push(`removed ${removedFiles} installer-written file(s) under ${LEGACY_ANTIGRAV_ROOT}/`);

  // 3. plugin skills — the same union removePluginSkillsFor reads, never a literal name.
  const skillNames = new Set([
    ...Object.values(loadCatalog()).flatMap((entry) => entry?.skills ?? []),
    ...Object.values(LEGACY_PLUGIN_SKILLS).flat(),
  ]);
  for (const name of skillNames) {
    if (!name || name.includes('/') || name.includes('\\') || name.startsWith('.')) continue;
    const dir = path.join(legacy, 'skills', name);
    if (!fs.existsSync(dir) || !insideLegacyRoot(legacy, dir)) continue;
    fs.rmSync(dir, { recursive: true, force: true });
    changes.push(`removed plugin skill ${LEGACY_ANTIGRAV_ROOT}/skills/${name}`);
  }

  // 4. the legacy MCP entry; delete the file only when the installer's own empty shell is all that is left.
  const mcpRel = LEGACY_MCP_CONFIG.antigrav.file;
  const unregistered = unregisterLegacy(ctx.cwd, 'antigrav');
  if (unregistered.status === 'removed') changes.push(`removed the codeadd-docs server from ${mcpRel}`);
  const mcpFile = path.join(ctx.cwd, mcpRel);
  if (fs.existsSync(mcpFile)) {
    let parsed = null;
    try {
      parsed = JSON.parse(fs.readFileSync(mcpFile, 'utf8'));
    } catch {
      // A file this cannot read is the user's — left alone.
    }
    const servers = parsed && typeof parsed === 'object' ? parsed.mcpServers : null;
    const onlyEmptyServers =
      servers && typeof servers === 'object' && Object.keys(parsed).length === 1 && Object.keys(servers).length === 0;
    if (onlyEmptyServers) {
      fs.rmSync(mcpFile, { force: true });
      changes.push(`deleted the emptied ${mcpRel}`);
    }
  }

  // 5. empty directories under .agent/, then .agent/ itself only if that left it empty.
  if (fs.existsSync(legacy) && fs.lstatSync(legacy).isDirectory()) {
    for (const entry of fs.readdirSync(legacy, { withFileTypes: true })) {
      if (entry.isDirectory()) pruneEmptyUnder(path.join(legacy, entry.name));
    }
    if (fs.readdirSync(legacy).length === 0) {
      fs.rmdirSync(legacy);
      changes.push(`removed the empty ${LEGACY_ANTIGRAV_ROOT}/`);
    }
  }

  return { changes };
}

// ---------------------------------------------------------------------------
// 0010 — the design plugin moves from ui-ux-pro-max to frontend-design
// ---------------------------------------------------------------------------

/** Provider keys whose name in the `skills` installer differs from ours. */
const SKILLS_AGENT_NAMES = { claude: 'claude-code', antigrav: 'antigravity' };

/**
 * Tell a project with the design plugin on that it now runs on frontend-design.
 *
 * It writes nothing. The plugin stays enabled, and `update` re-applies it right after the
 * migrations when the skill is found. When it is not, the user gets the exact commands: the CLI
 * never installs a third-party skill, `/add-setup` does it after the user's yes. ui-ux-pro-max
 * stays where it is, because it may be used outside Code Addiction.
 *
 * This speaks once. `reportNotDetectedPlugins` repeats the reminder on every later update.
 *
 * @param {{cwd: string, providers: {key: string}[]}} ctx
 * @returns {{changes: string[], notes: string[], warnings: string[]}}
 */
export function moveDesignToFrontendDesign(ctx) {
  const manifest = readManifest(ctx.cwd);
  if (manifest?.plugins?.design?.enabled !== true) return { changes: [], notes: [], warnings: [] };

  if (isPluginDetected('design')) {
    return {
      changes: [],
      notes: ['the design plugin now uses the frontend-design skill, already installed here. It no longer uses ui-ux-pro-max'],
      warnings: [],
    };
  }

  const agents = ctx.providers.map((p) => SKILLS_AGENT_NAMES[p.key] ?? p.key).join(' ') || '<your provider>';
  const global = manifest.scope === 'global' ? ' --global' : '';
  return {
    changes: [],
    notes: [],
    warnings: [
      'the design plugin now needs the frontend-design skill (Anthropic) in place of ui-ux-pro-max, and it is not installed here. ' +
        'The plugin stays on, but it has no effect until you:\n' +
        `  1. install the skill: npx skills add anthropics/skills --skill frontend-design --agent ${agents}${global}\n` +
        `  2. apply the plugin: codeadd plugins enable design${global}\n` +
        'Or run /add-setup in your AI editor: it offers both steps and asks before installing. Your ui-ux-pro-max skill was left alone.',
    ],
  };
}

export const MIGRATIONS = [
  {
    id: '0001-prune-legacy-orphans',
    description: 'Remove files shipped up to v0.7.1 that no later release ships',
    run: pruneLegacyOrphans,
  },
  {
    id: '0002-harvest-relations',
    description: 'Harvest the relationships the docs root already carries into ## Relations — additive only, no commit',
    run: harvestRelations,
  },
  {
    id: '0003-retire-about-suffix',
    description: 'Rewrite the retired -about type names and write each wiki page the id it already answered by',
    run: retireAboutSuffix,
  },
  {
    id: '0006-retire-board',
    description: 'Remove the retired board feature flag from the manifest — leaves .codeadd/board.json, the board branch and the clone alone, and says where the data stays',
    run: retireBoard,
  },
  {
    id: '0007-move-qa-auth-seed',
    description: 'Superseded by 0008 — no-op, kept so the ledger of projects that already ran it stays valid',
    run: supersededByRemoval,
  },
  {
    id: '0008-remove-qa-auth-seed',
    description: 'Remove a retired QA key from both settings files and tell the user to rerun /add-qa-setup (BREAKING for QA users)',
    run: removeRetiredQaKeys,
  },
  {
    id: '0009-antigrav-native-root',
    description: 'Move Antigravity from .agent/ to the native .agents/ — removes only what the installer wrote under .agent/, the legacy docs MCP entry and plugin skills; keeps user files',
    run: moveAntigravToNativeRoot,
  },
  {
    id: '0010-design-frontend-design',
    description: 'Tell a project with the design plugin on that it now uses frontend-design instead of ui-ux-pro-max, with the install command when the skill is missing. Installs and deletes nothing',
    run: moveDesignToFrontendDesign,
  },
];

/**
 * Every known migration id, sorted. Callers stamp this into a fresh install's
 * manifest so a pristine project never runs the back-catalogue.
 * @returns {string[]}
 */
export function allMigrationIds(registry = MIGRATIONS) {
  return registry.map((m) => m.id).sort();
}

/**
 * Migrations not yet recorded in the ledger, in id order.
 *
 * An absent, empty or malformed ledger all mean the same thing — nothing has
 * been applied — because a project predating this mechanism carries no field
 * at all, and a corrupted one must not silently skip repairs.
 *
 * @param {string[] | unknown} applied
 * @returns {{id: string, description: string, run: Function}[]}
 */
export function pendingMigrations(applied, registry = MIGRATIONS) {
  const ledger = new Set(Array.isArray(applied) ? applied : []);
  return [...registry].sort((a, b) => a.id.localeCompare(b.id)).filter((m) => !ledger.has(m.id));
}

/**
 * Run every pending migration in id order.
 *
 * NEVER THROWS. A migration that fails is reported and left out of the ledger
 * so the next run retries it, and the remaining migrations still run — an
 * update must not break because a repair did.
 *
 * @param {{cwd: string, providers: {dest: string}[]}} ctx
 * @param {string[]} applied  the current ledger
 * @param {{dryRun?: boolean, registry?: object[]}} [options]
 * @returns {{pending: string[], applied: string[], failed: {id: string, error: string}[], changes: string[], notes: string[], warnings: string[]}}
 */
export function runMigrations(ctx, applied, options = {}) {
  const { dryRun = false, registry = MIGRATIONS } = options;
  const pending = pendingMigrations(applied, registry);
  const result = { pending: pending.map((m) => m.id), applied: [], failed: [], changes: [], notes: [], warnings: [] };

  if (dryRun) return result;

  for (const migration of pending) {
    try {
      const outcome = migration.run({ cwd: ctx.cwd, providers: ctx.providers }) || {};
      result.applied.push(migration.id);
      result.changes.push(...(outcome.changes ?? []));
      // A MIGRATION'S REPORT IS NOT ITS CHANGE LIST, AND DROPPING IT IS A
      // SILENT FAILURE. `changes` says what was written; `notes` says what the
      // migration FOUND and could not act on — an id that resolves to no
      // document, a file skipped because it carries no `type:`. The harvest
      // computed all of that and it reached nobody until this line existed.
      result.notes.push(...(outcome.notes ?? []));
      result.warnings.push(...(outcome.warnings ?? []));
    } catch (err) {
      result.failed.push({ id: migration.id, error: err.message });
    }
  }

  return result;
}

/**
 * `codeadd migrate` — the manual driver.
 *
 * Required, not a convenience: `update` returns early when the project is
 * already on the latest version, so a project that needs a repair but no new
 * files has no other vehicle.
 */
export async function migrate(cwd, args = [], scope = 'project') {
  const manifest = readManifest(cwd);
  if (!manifest) {
    throw new Error('No ADD installation found. Run `npx codeadd install` first.');
  }

  const listOnly = args.includes('--list');
  const dryRun = args.includes('--dry-run');

  intro('ADD CLI - Migrate');

  const ledger = Array.isArray(manifest.migrations) ? manifest.migrations : [];
  const providers = resolveSelected(manifest.providers ?? [], manifest.scope ?? scope);
  const pending = pendingMigrations(ledger);

  if (listOnly) {
    for (const id of ledger) log.info(`applied  ${id}`);
    for (const m of pending) log.warn(`pending  ${m.id} — ${m.description}`);
    if (!ledger.length && !pending.length) log.info('No migrations defined.');
    outro('Done.');
    return;
  }

  if (pending.length === 0) {
    log.info('Nothing pending.');
    outro('Done.');
    return;
  }

  const result = runMigrations({ cwd, providers }, ledger, { dryRun });

  if (dryRun) {
    for (const id of result.pending) log.info(`would run  ${id}`);
    outro('Dry run — nothing written.');
    return;
  }

  for (const change of result.changes) log.success(`Migration: ${change}`);
  for (const note of result.notes ?? []) log.info(`Migration: ${note}`);
  for (const warning of result.warnings ?? []) log.warn(`Migration: ${warning}`);
  for (const failure of result.failed) log.warn(`${failure.id} failed: ${failure.error}`);

  if (result.applied.length > 0) {
    // Read-modify-write the whole object so no sibling field is dropped.
    const current = readManifest(cwd) ?? manifest;
    current.migrations = [...ledger, ...result.applied].sort();
    saveManifest(cwd, current);
    log.success(`Applied ${result.applied.length} migration(s).`);
  }

  outro('Done.');
}
