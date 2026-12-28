#!/usr/bin/env node
'use strict';
// ============================================
// DOC-GATE (native)
// The mechanical checks of the add--doc-schemas Validation Gate, run by a
// script so they cannot be skipped or done by eye. The checks that need
// reading (depth floors, density, hard bans, TL;DR content) stay with the
// caller.
// ============================================
// Usage:  node .codeadd/scripts/doc-gate.cjs <DOC_FILE> <SCHEMA> [DOCS_ROOT]
//         node .codeadd/scripts/doc-gate.cjs --knowledge-record <DOC_FILE>
// Output: GATE=pass|fail, then one `FAIL: <check> — <detail>` or
//         `WARN: <check> — <detail>` line per finding.
//         (--knowledge-record): KNOWLEDGE_RECORD=ok|broken, TLDR=...,
//         RELATIONS=..., DETAIL=...
// Exit:   0 pass/ok (warnings allowed), 1 fail/broken, 2 usage.
//
// WHAT IT CHECKS
//   frontmatter  a `---` block opens on line 1 and closes
//   type         `type: <SCHEMA>` exactly
//   schema       a `schema:` line is present (the document is being written now)
//   branch       schema `feature` only: `branch:` matches <kind>/<NNNN><L>-<slug>
//                and the slug equals the document's directory name; a missing
//                branch is a WARN (legacy documents predate the field)
//   relations    every line under `## Relations` is `- <type> [[<id>]]` with an
//                optional ` — <why>`, the type is caused_by, depends_on,
//                part_of or links_to, and the id is the `id:` of a document
//                under DOCS_ROOT (default: the `.codeadd/docs` folder that holds
//                the document). An unresolved id is a FAIL, as the gate says.
//                The single word `None` alone is the schema's "no relation"
//                line and passes; a section with no line at all fails, because
//                the schema writes `None` there.
// Dependencies: node:fs, node:path, docs-root.cjs.

const fs = require('node:fs');
const path = require('node:path');
const { DOCS_ROOT } = require('./docs-root.cjs');
const { checkDocument } = require('./feature-skills.cjs');

const BRANCH = /^[a-z]+\/[0-9]{4}[A-Z]-[a-z0-9-]+$/;
const RELATION = /^- (caused_by|depends_on|part_of|links_to) \[\[([^\]\s]+)\]\](?: — .+)?$/;
const KR_RELATION = /^- [^\s]+ \[\[[^\]\s]+\]\]/;

function frontmatter(text) {
  const lines = String(text).split(/\r?\n/);
  if (lines[0] !== '---') return null;
  const end = lines.indexOf('---', 1);
  if (end === -1) return null;
  const fields = {};
  for (const l of lines.slice(1, end)) {
    const m = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(l);
    if (m) fields[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
  }
  return fields;
}

function sectionLines(text, headingRe) {
  const lines = String(text).split(/\r?\n/);
  let fence = false;
  let start = -1;
  for (let i = 0; i < lines.length; i += 1) {
    if (/^```/.test(lines[i])) {
      fence = !fence;
      continue;
    }
    if (!fence && headingRe.test(lines[i])) {
      start = i;
      break;
    }
  }
  if (start === -1) return null;
  const out = [];
  fence = false;
  for (let i = start + 1; i < lines.length; i += 1) {
    const l = lines[i];
    if (/^```/.test(l)) fence = !fence;
    if (fence) continue;
    if (/^#{1,2} /.test(l)) break;
    if (l.trim() !== '') out.push(l.trim());
  }
  return out;
}

function relationLines(text) {
  return sectionLines(text, /^## Relations\s*$/);
}

function knowledgeRecordGate(docFile) {
  let text;
  try {
    if (!fs.existsSync(docFile) || !fs.statSync(docFile).isFile()) {
      return {
        status: 'broken',
        tldr: 'missing',
        relations: 'missing',
        detail: `missing or unreadable file: ${docFile}`,
      };
    }
    text = fs.readFileSync(docFile, 'utf8');
  } catch {
    return {
      status: 'broken',
      tldr: 'missing',
      relations: 'missing',
      detail: `missing or unreadable file: ${docFile}`,
    };
  }
  const tldr = sectionLines(text, /^## TL;DR\s*$/);
  const rels = relationLines(text);

  let tldrState = 'ok';
  if (tldr === null) tldrState = 'missing';
  else if (tldr.length === 0) tldrState = 'empty';

  let relState = 'ok';
  if (rels === null) relState = 'missing';
  else if (rels.length === 0) relState = 'empty';
  else if (!(rels.length === 1 && rels[0] === 'None') && !rels.some((l) => KR_RELATION.test(l))) {
    relState = 'invalid';
  }

  const ok = tldrState === 'ok' && relState === 'ok';
  const details = [];
  if (tldrState !== 'ok') details.push(`TL;DR ${tldrState}`);
  if (relState !== 'ok') {
    details.push(
      relState === 'invalid'
        ? '## Relations has no - <type> [[<id>]] line or None'
        : `## Relations ${relState}`,
    );
  }
  return {
    status: ok ? 'ok' : 'broken',
    tldr: tldrState,
    relations: relState,
    detail: ok ? 'TL;DR and Relations present' : details.join('; '),
  };
}

/** The `.codeadd/docs` folder above a document, or null. */
function findDocsRoot(docFile) {
  let dir = path.dirname(path.resolve(docFile));
  for (;;) {
    if (`${path.basename(path.dirname(dir))}/${path.basename(dir)}` === DOCS_ROOT) return dir;
    const up = path.dirname(dir);
    if (up === dir) return null;
    dir = up;
  }
}

/** Every `id:` of a markdown document under root. */
function knownIds(root) {
  const ids = new Set();
  const walk = (dir) => {
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.name === '.git' || e.name === 'node_modules') continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.name.endsWith('.md')) {
        const m = /^id:\s*(\S+)\s*$/m.exec(fs.readFileSync(full, 'utf8'));
        if (m) ids.add(m[1].replace(/^["']|["']$/g, ''));
      }
    }
  };
  walk(root);
  return ids;
}

function gate(docFile, schema, docsRootArg) {
  const text = fs.readFileSync(docFile, 'utf8');
  const findings = [];
  const fail = (check, detail) => findings.push({ level: 'FAIL', check, detail });
  const warn = (check, detail) => findings.push({ level: 'WARN', check, detail });

  const fm = frontmatter(text);
  if (!fm) {
    fail('frontmatter', 'no `---` block opening on line 1 and closing');
  } else {
    if (fm.type !== schema) fail('type', `expected \`type: ${schema}\`, found ${fm.type === undefined ? 'none' : `\`type: ${fm.type}\``}`);
    if (fm.schema === undefined || fm.schema === '') fail('schema', 'no `schema:` line');
    if (schema === 'feature') {
      if (!fm.branch) warn('branch', 'no `branch:` line (allowed only on a legacy document)');
      else if (!BRANCH.test(fm.branch)) fail('branch', `\`${fm.branch}\` does not match <kind>/<NNNN><L>-<slug>`);
      else {
        const slug = fm.branch.split('/')[1];
        const dirName = path.basename(path.dirname(path.resolve(docFile)));
        if (slug !== dirName) fail('branch', `slug \`${slug}\` is not the directory name \`${dirName}\``);
      }
    }
  }

  const rels = relationLines(text);
  if (rels && rels.length === 0) fail('relations', 'the section is empty; write the relation lines, or the single word None');
  else if (rels && rels.length === 1 && rels[0] === 'None') { /* no relation, asserted */ }
  else if (rels) {
    const root = docsRootArg || findDocsRoot(docFile);
    const ids = root ? knownIds(root) : null;
    if (!root) warn('relations', 'no .codeadd/docs folder above the document, ids not resolved');
    for (const line of rels) {
      const m = RELATION.exec(line);
      if (!m) fail('relations', line === 'None' ? 'None is the whole section or no line of it' : `malformed line: ${line}`);
      else if (ids && !ids.has(m[2])) fail('relations', `[[${m[2]}]] is the id of no document`);
    }
  }

  if (schema === 'feature-design' || schema === 'feature-plan') {
    for (const detail of checkDocument(docFile, schema)) fail('feature-skills', detail);
  }
  return findings;
}

function main(argv) {
  if (argv[2] === '--knowledge-record') {
    const docFile = argv[3];
    if (!docFile || argv.length !== 4) {
      process.stderr.write('Usage: doc-gate.cjs --knowledge-record <DOC_FILE>\n');
      return 2;
    }
    const r = knowledgeRecordGate(docFile);
    process.stdout.write(
      `KNOWLEDGE_RECORD=${r.status}\nTLDR=${r.tldr}\nRELATIONS=${r.relations}\nDETAIL=${r.detail}\n`,
    );
    return r.status === 'ok' ? 0 : 1;
  }

  const [docFile, schema, docsRootArg] = argv.slice(2);
  if (!docFile || !schema || argv.length > 5) {
    process.stderr.write('Usage: doc-gate.cjs <DOC_FILE> <SCHEMA> [DOCS_ROOT]\n');
    return 2;
  }
  if (!fs.existsSync(docFile) || !fs.statSync(docFile).isFile()) {
    process.stderr.write(`Cannot read ${docFile}\n`);
    return 2;
  }
  const findings = gate(docFile, schema, docsRootArg);
  const failed = findings.some((f) => f.level === 'FAIL');
  const lines = [`GATE=${failed ? 'fail' : 'pass'}`, ...findings.map((f) => `${f.level}: ${f.check} — ${f.detail}`)];
  process.stdout.write(`${lines.join('\n')}\n`);
  return failed ? 1 : 0;
}

if (require.main === module) process.exit(main(process.argv));
module.exports = { frontmatter, sectionLines, relationLines, knownIds, findDocsRoot, gate, knowledgeRecordGate, main };
