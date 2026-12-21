#!/usr/bin/env node
'use strict';
// ============================================
// BATCH-COMMIT (native)
// Close one /add-build batch in a single call: run the batch's verify commands,
// record BASE, stage the batch's files by path, commit with the Task-Id /
// Feature-Id trailers, record HEAD, and append the batch's ledger lines with the
// bracket filled in.
// ============================================
// Usage:
//   node .codeadd/scripts/batch-commit.cjs --feature-id <ID> --subject "<message>"
//        --verify "<command that must pass>"... [--expect-red "<test that must fail>"...]
//        [--task-id <T0N|area>] [--ledger <LEDGER_FILE> --line "<line>"...] --files <path>...
// In a --line, `{BASE}` and `{HEAD}` are replaced by the hashes this call recorded and
// `{STATUS}` by `red` when an --expect-red ran, `pass` otherwise:
//   --line "T02: complete (commits {BASE}..{HEAD}, BUILD_STATUS={STATUS}, review clean)"
// Output: VERIFIED=<n commands>, STATUS=pass|red, BASE=<sha>, HEAD=<sha>, STAGED=<n paths>, SKIPPED=<n absent>,
//         then build-ledger.cjs's own LEDGER= / CREATED= / LINES= / APPENDED= lines when
//         --line was given.
// Exit:   0 committed (and ledger written, when asked). 2 CLI misuse, checked before any
//         git write. 1 a git or ledger failure, with ERROR= on stderr; a ledger failure
//         after the commit still prints BASE= and HEAD=, so the line can be appended by hand
//         through build-ledger.cjs.
//
// THE VERIFY GATE IS THE SCRIPT'S: every --verify command runs first, from the current
// directory, and any non-zero exit stops the script before anything is staged: no
// commit, no ledger line, `VERIFY_FAILED=` and `EXIT=` on stdout and the end of the
// command's output on stderr, exit 1. A batch whose tests fail cannot be committed with
// `BUILD_STATUS=pass`, whatever the caller ran before. At least one --verify or
// --expect-red is required, and a syntax-only check (`node --check`, `bash -n`,
// `py_compile`, `true`, `echo`) is refused as a verify: it proves nothing about the tests.
//
// THE TDD RED PHASE IS EXPLICIT: a commit of tests written before their code passes them as
// --expect-red. Each must exit NON-zero (a test that already passes is wrong, so it stops the
// script with `VERIFY_UNEXPECTED_PASS=`), STATUS is `red`, and a --line claiming
// `BUILD_STATUS=pass` is refused. The build still goes in --verify and must pass.
//
// ONE TASK PER COMMIT: --task-id is one id (`T03`) or one area name, never a range or a list,
// and a --line that opens with a task id must open with this one.
//
// THE ROOT IS FOUND, NOT ASSUMED: the script runs from the nearest directory above the current
// one that holds `.codeadd/` and a `.git` entry (the project root, also from inside
// `.codeadd/docs`, which is another worktree), else from git's top level. Relative --files,
// --ledger and every verify command are taken from there.
//
// WHY ONE CALL: in agent mode a shell call holds one literal command, with no `$(...)`,
// no variable and no `&&`. The commit block of /add-build was therefore four or five
// calls in sequence, each waiting on the one before it. This script is that block.
//
// BY PATH, NEVER -A: only the paths given are staged; a path absent from the tree is
// skipped and counted, as the old `[ -e "$f" ] || continue` did. Nothing staged is a
// failure, not an empty commit. No shell is involved: git gets an argument array, so a
// subject with quotes, `$` or backticks is committed verbatim.
//
// NO IMPORT-TIME I/O OR EXIT: every side effect lives inside run().

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const USAGE = [
  'Usage: batch-commit.cjs --feature-id <ID> --subject "<message>" [--task-id <id>]',
  '         --verify "<command>"... [--ledger <LEDGER_FILE> --line "<line>"...] --files <path>...',
  '  --verify a build or test command; each must exit 0 before anything is staged',
  '  --expect-red a test written before its code; each must exit non-zero (TDD red phase)',
  '  --line   a ledger line; {BASE} and {HEAD} are filled in. Needs --ledger.',
  '  --files  the batch\'s files, staged by path; must come last',
];

function usage(reason) {
  if (reason) process.stderr.write(`${reason}\n`);
  process.stderr.write(USAGE.join('\n') + '\n');
  process.exit(2);
}

function fail(reason, extra = '') {
  if (extra) process.stdout.write(extra);
  process.stderr.write(`ERROR=${reason}\n`);
  process.exit(1);
}

// Syntax-only checks: they parse the code and run no test.
const WEAK_VERIFY = /^(node\s+(--check|-c)\b|bash\s+-n\b|sh\s+-n\b|python3?\s+-m\s+py_compile\b|true$|:$|exit\s+0$|echo\b)/;
// One task id (T03) or one area name: no range, list or space.
const SINGLE_TASK = /^(T\d+|(?!T\d)[A-Za-z][\w-]*)$/;

/** The project root: nearest ancestor holding `.codeadd/` and a `.git` entry, else git's top level, else `dir`. */
function projectRoot(dir) {
  for (let d = path.resolve(dir); ; d = path.dirname(d)) {
    if (fs.existsSync(path.join(d, '.codeadd')) && fs.existsSync(path.join(d, '.git'))) return d;
    if (path.dirname(d) === d) break;
  }
  const top = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: dir, encoding: 'utf8' });
  return top.status === 0 && top.stdout.trim() ? top.stdout.trim() : dir;
}

function git(args) {
  const r = spawnSync('git', args, { encoding: 'utf8' });
  return { status: r.status, stdout: (r.stdout || '').trim(), stderr: (r.stderr || '').trim() };
}

function parse(args) {
  const opts = { lines: [], verify: [], red: [], files: null };
  for (let i = 0; i < args.length; i += 1) {
    const a = args[i];
    if (a === '--files') {
      opts.files = args.slice(i + 1);
      break;
    }
    const value = args[i + 1];
    if (!['--feature-id', '--subject', '--task-id', '--ledger', '--line', '--verify', '--expect-red'].includes(a)) usage(`Unknown argument: ${a}`);
    if (value === undefined) usage(`${a} needs a value`);
    i += 1;
    if (a === '--line') opts.lines.push(value);
    else if (a === '--verify') opts.verify.push(value);
    else if (a === '--expect-red') opts.red.push(value);
    else if (a === '--feature-id') opts.featureId = value;
    else if (a === '--subject') opts.subject = value;
    else if (a === '--task-id') opts.taskId = value;
    else if (a === '--ledger') opts.ledger = value;
  }
  return opts;
}

function run(argv) {
  const opts = parse(argv.slice(2));
  if (!opts.featureId) usage('--feature-id is required');
  if (!opts.subject || opts.subject.trim() === '') usage('--subject is required');
  if (opts.taskId !== undefined && opts.taskId === '') usage('--task-id must not be empty');
  if (!opts.files || opts.files.length === 0) usage('--files needs at least one path');
  if (opts.files.some((f) => f === '')) usage('--files must not hold an empty path');
  if (opts.lines.length > 0 && !opts.ledger) usage('--line needs --ledger');
  if (opts.ledger !== undefined && opts.ledger === '') usage('--ledger must not be empty');
  if (opts.verify.length + opts.red.length === 0) usage('--verify is required: the build or test command that must pass first');
  if ([...opts.verify, ...opts.red].some((v) => v.trim() === '')) usage('--verify and --expect-red must not be empty');
  const weak = opts.verify.find((v) => WEAK_VERIFY.test(v.trim()));
  if (weak) usage(`--verify "${weak}" is a syntax check, not a verify: pass the build and the task's tests`);
  if (opts.taskId !== undefined && !SINGLE_TASK.test(opts.taskId)) usage(`--task-id "${opts.taskId}" names more than one task: one commit per task`);
  const red = opts.red.length > 0;
  for (const line of opts.lines) {
    const id = /^(T\d+):/.exec(line);
    if (id && opts.taskId && id[1] !== opts.taskId) usage(`--line "${line}" is another task's: one commit per task`);
    if (red && /BUILD_STATUS=pass/.test(line)) usage('--expect-red commits a red phase: write BUILD_STATUS={STATUS}, never pass');
  }
  for (const line of opts.lines) {
    if (line === '' || line.includes('\n')) usage('a --line must be one non-empty line');
  }

  process.chdir(projectRoot(process.cwd()));

  // shell: true so `npm test` resolves on every platform; the command is the caller's own,
  // written out in the same call the engine's safety check already sees.
  const sh = (cmd) => spawnSync(cmd, { shell: true, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const tail = (v) => `${v.stdout || ''}${v.stderr || ''}`.trimEnd().split('\n').slice(-60).join('\n');
  for (const cmd of opts.verify) {
    const v = sh(cmd);
    if (v.status !== 0) {
      process.stdout.write(`VERIFY_FAILED=${cmd}\nEXIT=${v.status === null ? 'signal' : v.status}\n`);
      fail(`verify failed, nothing was staged or committed:\n${tail(v)}`);
    }
  }
  for (const cmd of opts.red) {
    const v = sh(cmd);
    if (v.status === 0) {
      process.stdout.write(`VERIFY_UNEXPECTED_PASS=${cmd}\n`);
      fail(`a red-phase test passed before its code exists: the test is wrong or the feature already exists. Nothing was staged:\n${tail(v)}`);
    }
  }
  const status = red ? 'red' : 'pass';

  const base = git(['rev-parse', 'HEAD']);
  if (base.status !== 0) fail(`git rev-parse HEAD failed: ${base.stderr}`);

  const present = opts.files.filter((f) => fs.existsSync(f));
  const skipped = opts.files.length - present.length;
  if (present.length === 0) fail('none of the --files exists in the tree; nothing to commit');

  const add = git(['add', '--', ...present]);
  if (add.status !== 0) fail(`git add failed: ${add.stderr}`);

  const staged = git(['diff', '--cached', '--quiet']);
  if (staged.status === 0) fail('nothing staged: the files carry no change');

  const message = ['commit', '-q', '-m', opts.subject];
  if (opts.taskId) message.push('-m', `Task-Id: ${opts.taskId}`);
  message.push('-m', `Feature-Id: ${opts.featureId}`);
  const commit = git(message);
  if (commit.status !== 0) fail(`git commit failed: ${commit.stderr || commit.stdout}`);

  const head = git(['rev-parse', 'HEAD']);
  if (head.status !== 0) fail(`git rev-parse HEAD failed after the commit: ${head.stderr}`);

  const contract = `VERIFIED=${opts.verify.length + opts.red.length}\nSTATUS=${status}\nBASE=${base.stdout}\nHEAD=${head.stdout}\nSTAGED=${present.length}\nSKIPPED=${skipped}\n`;
  if (opts.lines.length === 0) {
    process.stdout.write(contract);
    process.exit(0);
  }

  const lines = opts.lines.map((l) =>
    l.split('{BASE}').join(base.stdout).split('{HEAD}').join(head.stdout).split('{STATUS}').join(status));
  const ledger = spawnSync(process.execPath, [path.join(__dirname, 'build-ledger.cjs'), opts.ledger, '--lines', ...lines], {
    encoding: 'utf8',
  });
  if (ledger.status !== 0) {
    fail(`the commit landed but build-ledger.cjs exited ${ledger.status}: ${(ledger.stderr || '').trim()}`, contract);
  }
  process.stdout.write(contract + (ledger.stdout || ''));
  process.exit(0);
}

if (require.main === module) {
  run(process.argv);
}

module.exports = { parse, projectRoot };
