#!/usr/bin/env node
/**
 * context-budget.cjs — How much instruction text each product command puts in the model's context.
 *
 * Reads the product source (framwork/.codeadd/), never the built trees, so it needs no build and
 * gives the same answer for every provider: the build only adds a short frontmatter and resolves
 * paths. HTML comments are stripped first, as the build strips them.
 *
 * Two numbers per command:
 *   start       the command, plus every skill file it names before its first `## STEP` heading
 *               (the skills a run loads before it starts working), plus the interaction skill the
 *               `agent-mode.interaction` slot loads on a default install (add--human-interaction).
 *   referenced  the command, plus every distinct skill file it names anywhere, plus the same
 *               interaction skill. An upper bound of what one run can be told to read.
 * A command with no `## STEP` heading counts every skill it names as start.
 *
 * What it does not count: the agents a command dispatches (they run in their own context), the
 * project's own files, and anything a skill in turn tells the model to read.
 *
 * Usage:
 *   node scripts/context-budget.cjs            # table: KB and estimated tokens (4 bytes a token)
 *   node scripts/context-budget.cjs --json     # the same numbers as JSON
 *   node scripts/context-budget.cjs --check    # compare with scripts/context-budget.json
 *   node scripts/context-budget.cjs --lower    # write the measured value where it is LOWER than
 *                                              # the recorded limit; never raises a limit
 *
 * The limits in scripts/context-budget.json are bytes. Raising one is a deliberate hand edit in
 * the same PR that grows the command, so a reviewer sees it. A slice that slims a command runs
 * --lower to lock the gain in.
 *
 * Exit codes: 0 within budget (or no --check), 1 over budget or a command missing from the
 * budget file, 2 usage error.
 *
 * Node built-ins only; reads files, writes only scripts/context-budget.json and only with --lower.
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { stripHtmlComments } = require('./build.js');

const ROOT = path.resolve(__dirname, '..');
const BUDGET_FILE = path.join(__dirname, 'context-budget.json');
const INTERACTION_SLOT = 'slot:agent-mode.interaction';
const DEFAULT_INTERACTION = 'add--human-interaction/SKILL.md';
const SKILL_REF = /\{\{skill:([a-z0-9-]+\/[A-Za-z0-9_./-]+\.md)\}\}/g;

function readStripped(file) {
  return stripHtmlComments(fs.readFileSync(file, 'utf8'));
}

function bytes(text) {
  return Buffer.byteLength(text, 'utf8');
}

/** Index of the first `## STEP` heading outside a code fence, or -1. */
function firstStepOffset(text) {
  let offset = 0;
  let inFence = false;
  for (const line of text.split('\n')) {
    if (line.startsWith('```')) inFence = !inFence;
    else if (!inFence && /^## STEP\b/.test(line)) return offset;
    offset += line.length + 1;
  }
  return -1;
}

function skillRefs(text) {
  const refs = new Set();
  for (const m of text.matchAll(SKILL_REF)) refs.add(m[1]);
  return refs;
}

/**
 * Measure one command.
 * @param {string} codeaddDir  the framwork/.codeadd directory (or a fixture with the same layout)
 * @param {string} name        command name, e.g. add-build
 */
function measureCommand(codeaddDir, name) {
  const raw = fs.readFileSync(path.join(codeaddDir, 'commands', `${name}.md`), 'utf8');
  const text = stripHtmlComments(raw);
  const cut = firstStepOffset(text);
  const startRefs = skillRefs(cut === -1 ? text : text.slice(0, cut));
  const allRefs = skillRefs(text);
  if (raw.includes(INTERACTION_SLOT)) {
    startRefs.add(DEFAULT_INTERACTION);
    allRefs.add(DEFAULT_INTERACTION);
  }
  const missing = [];
  const sizeOf = (ref) => {
    const file = path.join(codeaddDir, 'skills', ref);
    if (!fs.existsSync(file)) {
      missing.push(ref);
      return 0;
    }
    return bytes(readStripped(file));
  };
  const own = bytes(text);
  const startFiles = [...startRefs].sort();
  return {
    name,
    command: own,
    start: own + startFiles.reduce((sum, ref) => sum + sizeOf(ref), 0),
    referenced: own + [...allRefs].reduce((sum, ref) => sum + sizeOf(ref), 0),
    startFiles,
    missing: [...new Set(missing)].sort(),
  };
}

function measureAll(codeaddDir = path.join(ROOT, 'framwork', '.codeadd')) {
  return fs
    .readdirSync(path.join(codeaddDir, 'commands'))
    .filter((f) => f.endsWith('.md'))
    .map((f) => measureCommand(codeaddDir, f.slice(0, -3)))
    .sort((a, b) => b.start - a.start);
}

function readBudget(file = BUDGET_FILE) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

/** @returns {string[]} one line per breach; empty when every command is within its limits */
function checkBudget(measured, budget) {
  const problems = [];
  for (const m of measured) {
    const limit = budget.commands && budget.commands[m.name];
    if (!limit) {
      problems.push(`${m.name}: no limit in scripts/context-budget.json (add one: start ${m.start}, referenced ${m.referenced})`);
      continue;
    }
    for (const key of ['start', 'referenced']) {
      if (m[key] > limit[key]) {
        problems.push(`${m.name}: ${key} ${m[key]} bytes is over its limit of ${limit[key]} (+${m[key] - limit[key]})`);
      }
    }
  }
  return problems;
}

/** Lower each limit to the measured value when that is smaller. Never raises. */
function lowerBudget(measured, budget) {
  const next = { ...budget, commands: { ...budget.commands } };
  const changed = [];
  for (const m of measured) {
    const limit = next.commands[m.name];
    if (!limit) continue;
    const updated = { ...limit };
    for (const key of ['start', 'referenced']) {
      if (m[key] < limit[key]) {
        updated[key] = m[key];
        changed.push(`${m.name}.${key}: ${limit[key]} -> ${m[key]}`);
      }
    }
    next.commands[m.name] = updated;
  }
  return { budget: next, changed };
}

const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
const tokens = (n) => `~${Math.round(n / 4 / 100) / 10}k`;

function table(measured) {
  const lines = ['command            start                 referenced            start skills'];
  for (const m of measured) {
    lines.push(
      `${m.name.padEnd(18)} ${kb(m.start).padStart(9)} ${tokens(m.start).padStart(7)} tok  ` +
        `${kb(m.referenced).padStart(9)} ${tokens(m.referenced).padStart(7)} tok  ` +
        m.startFiles.map((f) => f.replace('/SKILL.md', '')).join(', '),
    );
  }
  return lines.join('\n');
}

function main(argv) {
  const args = new Set(argv);
  const known = new Set(['--json', '--check', '--lower']);
  for (const a of args) {
    if (!known.has(a)) {
      console.error(`Unknown option: ${a}. Use --json, --check or --lower.`);
      return 2;
    }
  }
  const measured = measureAll();
  for (const m of measured) {
    if (m.missing.length) console.error(`WARN ${m.name}: names skill files that do not exist: ${m.missing.join(', ')}`);
  }
  if (args.has('--lower')) {
    const { budget, changed } = lowerBudget(measured, readBudget());
    fs.writeFileSync(BUDGET_FILE, `${JSON.stringify(budget, null, 2)}\n`);
    console.log(changed.length ? changed.join('\n') : 'BUDGET=unchanged');
    return 0;
  }
  console.log(args.has('--json') ? JSON.stringify(measured, null, 2) : table(measured));
  if (args.has('--check')) {
    const problems = checkBudget(measured, readBudget());
    if (problems.length) {
      console.error(`BUDGET=over\n${problems.join('\n')}`);
      return 1;
    }
    console.log('BUDGET=ok');
  }
  return 0;
}

module.exports = { measureCommand, measureAll, checkBudget, lowerBudget, firstStepOffset, skillRefs };

if (require.main === module) process.exitCode = main(process.argv.slice(2));
