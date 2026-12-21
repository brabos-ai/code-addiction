import fs from 'node:fs';
import path from 'node:path';

const REFS = path.resolve(
  import.meta.dirname, '..', '..', '..', 'framwork', '.codeadd', 'skills', 'add--subagent-driven-development', 'references',
);
const POINTER = /add--subagent-driven-development\/references\/(add-build-[a-z0-9-]+\.md)/g;

/**
 * A command's text with its chapters read in: each chapter the command points at is inserted
 * IN PLACE, right after the paragraph that points at it (the first one, when several do).
 *
 * The mode- and route-specific parts of /add-build moved out of the command and into chapters,
 * `add--subagent-driven-development/references/add-build-*.md`, which a run reads when the step
 * that decides says so. A suite that pins what /add-build SAYS must read the text a run can reach,
 * and the in-place insert keeps a slice between two headings of one chapter working. Works on the
 * source (`{{skill:...}}`) and on a provider's built file (the resolved path).
 * @param {string} text  the command, source or built
 * @returns {string}
 */
export function withChapters(text) {
  let out = text;
  const seen = new Set();
  for (const m of [...text.matchAll(POINTER)]) {
    const name = m[1];
    if (seen.has(name)) continue;
    seen.add(name);
    const at = out.indexOf(m[0]);
    const end = out.indexOf('\n\n', at);
    const cut = end === -1 ? out.length : end;
    const chapter = fs.readFileSync(path.join(REFS, name), 'utf8').replace(/\n$/, '');
    out = `${out.slice(0, cut)}\n\n${chapter}${out.slice(cut)}`;
  }
  return out;
}
