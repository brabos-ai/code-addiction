import fs from 'node:fs';
import path from 'node:path';
import { withFallbacks } from './with-fallbacks.js';

const BUILD_REFS = path.resolve(
  import.meta.dirname, '..', '..', '..', 'framwork', '.codeadd', 'skills', 'add--subagent-driven-development', 'references',
);
const DONE_REFS = path.resolve(
  import.meta.dirname, '..', '..', '..', 'framwork', '.codeadd', 'skills', 'add--doc-schemas', 'references',
);
const POINTER = /(add--subagent-driven-development\/references\/(add-build-[a-z0-9-]+\.md)|add--doc-schemas\/references\/(add-done-[a-z0-9-]+\.md))/g;

/**
 * A command's text with its chapters read in: each chapter the command points at is inserted
 * IN PLACE, right after the paragraph that points at it (the first one, when several do).
 *
 * The mode- and route-specific parts of /add-build and /add-done moved out of the commands and
 * into chapters, which a run reads when the step that decides says so. A suite that pins what
 * a command SAYS must read the text a run can reach, and the in-place insert keeps a slice
 * between two headings of one chapter working. Works on the source (`{{skill:...}}`) and on a
 * provider's built file (the resolved path).
 * @param {string} text  the command, source or built
 * @returns {string}
 */
export function withChapters(text) {
  if (text.trimStart().startsWith('{')) return text;
  let out = text;
  const seen = new Set();
  for (const m of [...text.matchAll(POINTER)]) {
    const name = m[2] || m[3];
    const dir = m[2] ? BUILD_REFS : DONE_REFS;
    const line = text.slice(text.lastIndexOf('\n', m.index) + 1, m.index);
    if (seen.has(name) || /^- skill:/.test(line)) continue; // the uses: block declares, it does not point
    seen.add(name);
    const at = out.indexOf(m[0], out.indexOf(text.slice(m.index - 40, m.index)));
    const end = out.indexOf('\n\n', at);
    const cut = end === -1 ? out.length : end;
    const chapter = withFallbacks(fs.readFileSync(path.join(dir, name), 'utf8').replace(/\n$/, ''));
    out = `${out.slice(0, cut)}\n\n${chapter}${out.slice(cut)}`;
  }
  return out;
}

const SCHEMAS = path.resolve(
  import.meta.dirname, '..', '..', '..', 'framwork', '.codeadd', 'skills', 'add--doc-schemas', 'references', 'schemas',
);
const SCHEMA_ROW = /^\| `([a-z-]+)` \| `[^`]*references\/schemas\/\1\.md[^`]*` \|$/gm;

/**
 * `add--doc-schemas/references/new-feature.md` with its schema files read in: each schema the
 * `## Schemas` table lists is inserted after the table, in table order, so the text reads as it did
 * when the six schemas lived in that one file. A suite that pins what a schema SAYS reads through it.
 * @param {string} text  new-feature.md, source or built
 * @returns {string}
 */
export function withSchemas(text) {
  const names = [...text.matchAll(SCHEMA_ROW)].map((m) => m[1]);
  if (!names.length) return text;
  const lastRow = [...text.matchAll(SCHEMA_ROW)].pop();
  const at = lastRow.index + lastRow[0].length;
  const bodies = names.map((n) => fs.readFileSync(path.join(SCHEMAS, `${n}.md`), 'utf8').replace(/\n$/, ''));
  return `${text.slice(0, at)}\n\n${bodies.join('\n\n')}${text.slice(at)}`;
}
