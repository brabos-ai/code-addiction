import fs from 'node:fs';
import path from 'node:path';
import { agentDest } from './providers.js';

/**
 * The copy pass and the obsolete-file prune that install, update and the
 * modify core all run. A leaf module on purpose: it imports only providers.js,
 * so installer.js, updater.js and modify.js can all import it without a cycle.
 */

/**
 * Paths that survive an overwrite. This is the single definition of "never
 * delete this" for install, update AND modify — installer.js re-exports it, and
 * updater.js imports it rather than keeping a copy, because two definitions
 * will diverge and the one that diverges deletes someone's session history.
 */
export const PRESERVE_PATTERNS = [/\/history\//, /\.local\.json$/, /(^|\/)\.codeadd\/baselines\//];

/**
 * @param {string} relPath  path relative to the install root
 * @returns {boolean}
 */
export function shouldPreserve(relPath) {
  return PRESERVE_PATTERNS.some((p) => p.test(relPath));
}

/**
 * Copy entries from the release zip that match a source prefix to a destination
 * directory. The release asset zip uses `framwork/` prefix (e.g.
 * "framwork/.claude/commands/add-help.md").
 *
 * @param {import('adm-zip')} zip
 * @param {string} srcPrefix  path inside zip (e.g. "framwork/.codeadd")
 * @param {string} destDir    absolute destination directory
 * @param {string} cwd        install root the returned paths are relative to
 * @param {boolean} skipPreserved  leave PRESERVE_PATTERNS matches untouched
 * @returns {string[]} relative paths (from cwd) of files copied
 */
function copyFromZip(zip, srcPrefix, destDir, cwd, skipPreserved) {
  const copied = [];
  const prefix = `${srcPrefix}/`;

  for (const entry of zip.getEntries()) {
    if (!entry.entryName.startsWith(prefix)) continue;
    if (entry.isDirectory) continue;

    const relativeToDest = entry.entryName.slice(prefix.length);
    if (!relativeToDest) continue;

    if (skipPreserved && shouldPreserve(relativeToDest)) continue;

    const destFile = path.join(destDir, relativeToDest);
    fs.mkdirSync(path.dirname(destFile), { recursive: true });
    fs.writeFileSync(destFile, entry.getData());

    copied.push(path.relative(cwd, destFile).replace(/\\/g, '/'));
  }

  return copied;
}

/**
 * Copy `.codeadd/` and every given provider out of the release zip.
 *
 * `skipPreserved` is the one place install and update differ: install copies
 * everything, update leaves PRESERVE_PATTERNS matches alone. Each keeps its
 * current behaviour by passing its own value.
 *
 * @param {import('adm-zip')} zip
 * @param {string} targetDir  install root (project dir or home dir)
 * @param {{src: string, dest: string, agentsSrc?: string, agentsDest?: string}[]} providers  resolveSelected() entries
 * @param {{skipPreserved?: boolean}} [options]
 * @returns {string[]} relative paths written
 */
export function copyRelease(zip, targetDir, providers, { skipPreserved = false } = {}) {
  const written = [];

  written.push(...copyFromZip(zip, 'framwork/.codeadd', path.join(targetDir, '.codeadd'), targetDir, skipPreserved));

  // Pass 1: main provider trees (e.g. framwork/.agents -> .agents/).
  for (const p of providers) {
    written.push(...copyFromZip(zip, p.src, path.join(targetDir, p.dest), targetDir, skipPreserved));
  }

  // Pass 2: provider-specific overlays (e.g. framwork/.antigravity -> .agents/,
  // framwork/.codex -> .codex/). Running overlays after every p.src guarantees
  // antigrav's unbaked command-skills win regardless of --providers order.
  for (const p of providers) {
    if (p.agentsSrc) {
      written.push(...copyFromZip(zip, p.agentsSrc, path.join(targetDir, agentDest(p)), targetDir, skipPreserved));
    }
  }

  return [...new Set(written)];
}

/**
 * Remove the directories a deleted file left empty, walking up from its parent.
 * Stops at the first directory that is not empty. Depth is counted on the manifest
 * path (relative, `/`-separated): a directory is removable only with two or more
 * segments, so `.claude/skills/add--x` and `.claude/skills` may go and `.claude` never.
 *
 * @param {string} targetDir
 * @param {string} relFile  manifest path of the file just removed
 */
function removeEmptiedDirs(targetDir, relFile) {
  const segments = relFile.split('/').slice(0, -1);
  while (segments.length >= 2) {
    try {
      const dir = path.join(targetDir, ...segments);
      if (fs.readdirSync(dir).length > 0) return;
      fs.rmdirSync(dir);
    } catch {
      // A directory we cannot read or remove is skipped, like an unremovable file.
      return;
    }
    segments.pop();
  }
}

/**
 * Delete every file the prior install wrote that this one did not, and the
 * directories that leaves empty.
 *
 * @param {string} targetDir
 * @param {string[]} priorFiles    the previous manifest's `files`
 * @param {string[]|Set<string>} writtenFiles  what the copy just wrote
 * @returns {number} files removed (directories are not counted)
 */
export function pruneObsolete(targetDir, priorFiles, writtenFiles) {
  const written = writtenFiles instanceof Set ? writtenFiles : new Set(writtenFiles);
  let removed = 0;
  for (const old of priorFiles ?? []) {
    if (written.has(old) || shouldPreserve(old)) continue;
    try {
      const full = path.join(targetDir, old);
      if (fs.existsSync(full)) {
        fs.unlinkSync(full);
        removed++;
        removeEmptiedDirs(targetDir, old);
      }
    } catch {
      // A file we cannot remove is not worth failing an install over.
    }
  }
  return removed;
}
