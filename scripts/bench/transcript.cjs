#!/usr/bin/env node
'use strict';
/**
 * transcript.cjs — What one benchmark call did, from Claude Code's own transcript: every Bash
 * command in order, whether it failed and the start of its output, then the model's last words.
 * Use it on the session a result line names when a run ends `stopped` or `failed`.
 *
 * Usage: node scripts/bench/transcript.cjs <session-id> [--subagents] [--failed]
 *   --subagents  also list the Bash calls of the subagents that session dispatched
 *   --failed     only the calls that failed
 * Exit: 0 printed, 1 transcript not found, 2 usage.
 *
 * Reads ~/.claude/projects on this machine; it never sends anything anywhere.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const lib = require('./lib.cjs');

function readEntries(file) {
  const out = [];
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    try {
      out.push(JSON.parse(line));
    } catch {
      // a partial last line is not an entry
    }
  }
  return out;
}

function find(session) {
  const base = path.join(os.homedir(), '.claude', 'projects');
  if (!fs.existsSync(base)) return null;
  for (const dir of fs.readdirSync(base)) {
    const file = path.join(base, dir, `${session}.jsonl`);
    if (fs.existsSync(file)) return { file, subDir: path.join(base, dir, session, 'subagents') };
  }
  return null;
}

function print(label, entries, onlyFailed) {
  const calls = lib.bashTrail(entries);
  console.log(`== ${label}: ${calls.length} Bash calls, ${calls.filter((c) => c.error).length} failed`);
  calls.forEach((c, i) => {
    if (onlyFailed && !c.error) return;
    const mark = c.error === null ? 'NO RESULT' : c.error ? 'FAILED' : 'ok';
    console.log(`#${i + 1} [${mark}] $ ${c.command}`);
    if (c.output) console.log(`    ${c.output}`);
  });
}

function main(argv) {
  const args = argv.slice(2);
  const session = args.find((a) => !a.startsWith('--'));
  if (!session || args.some((a) => a.startsWith('--') && !['--subagents', '--failed'].includes(a))) {
    process.stderr.write('Usage: transcript.cjs <session-id> [--subagents] [--failed]\n');
    return 2;
  }
  const where = find(session);
  if (!where) {
    process.stderr.write(`No transcript for session ${session} under ~/.claude/projects\n`);
    return 1;
  }
  const onlyFailed = args.includes('--failed');
  const entries = readEntries(where.file);
  print(`session ${session}`, entries, onlyFailed);
  if (args.includes('--subagents') && fs.existsSync(where.subDir)) {
    for (const f of fs.readdirSync(where.subDir).filter((n) => n.endsWith('.jsonl')).sort()) {
      print(`subagent ${f}`, readEntries(path.join(where.subDir, f)), onlyFailed);
    }
  }
  console.log('== last words');
  console.log(lib.lastAssistantText(entries) || '(none)');
  return 0;
}

if (require.main === module) process.exit(main(process.argv));
module.exports = { main };
