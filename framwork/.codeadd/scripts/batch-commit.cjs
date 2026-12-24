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
//        [--partial "<task test still needing a later task>"...] [--task-id <T0N|area>]
//        [--tasks <TASKS_FILE>] [--ledger <LEDGER_FILE> --line "<line>"...] --files <path>...
// In a --line, `{BASE}` and `{HEAD}` are replaced by the hashes this call recorded and
// `{STATUS}` by `red` when an --expect-red ran, `partial` when a --partial failed, `pass` otherwise:
//   --line "T02: complete (commits {BASE}..{HEAD}, BUILD_STATUS={STATUS}, review clean)"
// The last stdout lines always repeat the outcome (STATUS=, RESULT=, or VERIFY_FAILED= and EXIT=),
// so a caller that reads only the end of the output still sees it.
// Output: VERIFIED=<n commands>, STATUS=pass|red|partial, BASE=<sha>, HEAD=<sha>, STAGED=<n paths>, SKIPPED=<n absent>,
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
// --expect-red or --partial is required, and a syntax-only or load-only check (`node --check`,
// `node -e "require ..."`, `bash -n`, `py_compile`, `true`, `echo`) is refused as a verify: it
// proves nothing about the tests. A --partial alone is enough: no passing command is needed beside it.
//
// THE TDD RED PHASE IS EXPLICIT: a commit of tests written before their code passes them as
// --expect-red. Each must exit NON-zero (a test that already passes is wrong, so it stops the
// script with `VERIFY_UNEXPECTED_PASS=`) and STATUS is `red`. The build still goes in --verify and must pass.
//
// THE STATUS IS THE SCRIPT'S: a --line may only write BUILD_STATUS={STATUS}; any status typed
// by hand (`BUILD_STATUS=pass`, `=partial`) is refused, so the ledger says what the script saw.
// A task's `complete` line must carry BUILD_STATUS={STATUS} and no other status word (`red`).
//
// A TDD CONTRACT TEST IS A TASK TOO: --task-id T-TEST-01 is one test per commit, and with --tasks
// the backticked test path on its `## TDD` line must appear in an --expect-red command.
//
// THE TASK'S OWN TEST: with --tasks and a T0N --task-id, the task's `Verify:` command from
// tasks.md (its first backticked span) must be one of the --verify, --partial or --expect-red
// commands, exactly. A filter of older tests that does not run the task's own is refused.
// When those tests still need a later task, they go as --partial: the commit lands and STATUS is
// `partial`.
//
// ONE TASK PER COMMIT: --task-id is one id (`T03`, `T-TEST-01`) or one area name, never a range or a list,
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
// failure, not an empty commit, unless --no-change says so.
//
// A TASK THAT CHANGES NO FILE: a validation-only task passes --no-change and no --files. Its
// verify still runs first, nothing is staged, and the commit is empty, carrying the trailers,
// so its `complete` line has a range the ledger can check. A staged change or --expect-red
// beside --no-change is refused: never edit a file only to have something to commit. No shell is involved: git gets an argument array, so a
// subject with quotes, `$` or backticks is committed verbatim.
//
// NO IMPORT-TIME I/O OR EXIT: every side effect lives inside run().

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const FLAGS = ['--feature-id', '--subject', '--task-id', '--ledger', '--line', '--verify', '--expect-red', '--partial', '--tasks'];

const USAGE = [
  'Usage: batch-commit.cjs --feature-id <ID> --subject "<message>" [--task-id <id>]',
  '         --verify "<command>"... [--ledger <LEDGER_FILE> --line "<line>"...] --files <path>... | --no-change',
  '  --verify a build or test command; each must exit 0 before anything is staged',
  '  --expect-red a test written before its code; each must exit non-zero (TDD red phase)',
  '  --partial the task\'s own tests that still need a later task; a failure records partial',
  '  --task-id one task: T03, a TDD test T-TEST-01, or an area name',
  '  --tasks  tasks.md: the task\'s Verify (a T-TEST\'s test file) must be among the commands above',
  '  --line   a ledger line; {BASE}, {HEAD}, {STATUS} and, on a tests line, {ADDED} are filled in. Needs --ledger.',
  '           Write BUILD_STATUS={STATUS}: a status written by hand is refused.',
  '  --files  the batch\'s files, staged by path; must come last',
  '  --no-change a task that changes no file (validation only): no --files, an empty commit',
  '  Each command runs in a shell: quote any part that holds ( ) * ? or spaces, e.g. a test-name pattern.',
];

// The reason comes LAST, after the usage, so a caller that keeps only the tail still reads it.
function usage(reason) {
  process.stderr.write(USAGE.join('\n') + '\n');
  if (reason) process.stderr.write(`REFUSED: ${reason}\n`);
  process.exit(2);
}

function fail(reason, extra = '') {
  // stderr first, the KEY=VALUE outcome last, so the end of the output carries it.
  process.stderr.write(`ERROR=${reason}\n`);
  if (extra) process.stdout.write(extra);
  process.exit(1);
}

// Syntax-only or load-only checks: they parse or require the code and run no test.
const WEAK_VERIFY = /^(node\s+(--check|-c)\b|node\s+(-e|-p|--eval|--print)\s+["']?\s*(require|import)\s*\(|bash\s+-n\b|sh\s+-n\b|python3?\s+-m\s+py_compile\b|python3?\s+-c\s+["']?\s*import\b|true$|:$|exit\s+0$|echo\b)/;
// One task id (T03) or one area name: no range, list or space.
const SINGLE_TASK = /^(T\d+|T-TEST-\d+|(?!T\d|T-TEST)[A-Za-z][\w-]*)$/;
// A tasks.md task id: an Execution task (T03) or a TDD contract test (T-TEST-01).
const TASK_ID = /^(T\d+|T-TEST-\d+)$/;
const LINE_TASK = /^(T\d+|T-TEST-\d+):/;

/** The project root: nearest ancestor holding `.codeadd/` and a `.git` entry, else git's top level, else `dir`. */
function projectRoot(dir) {
  for (let d = path.resolve(dir); ; d = path.dirname(d)) {
    if (fs.existsSync(path.join(d, '.codeadd')) && fs.existsSync(path.join(d, '.git'))) return d;
    if (path.dirname(d) === d) break;
  }
  const top = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: dir, encoding: 'utf8' });
  return top.status === 0 && top.stdout.trim() ? top.stdout.trim() : dir;
}

/** A task's `Verify:` command in tasks.md: its first backticked span, '' when it has none, undefined when the task is absent. */
function taskVerify(text, id) {
  const lines = String(text).split(/\r?\n/);
  const head = new RegExp(`^- \\[[ xX!]\\] ${id}\\b`);
  const start = lines.findIndex((l) => head.test(l));
  if (start === -1) return undefined;
  for (let i = start + 1; i < lines.length && !/^\S/.test(lines[i]); i += 1) {
    const m = /^\s+[-*]\s+Verify\s*:\s*(.*)$/.exec(lines[i]);
    if (m) {
      const tick = /`([^`]+)`/.exec(m[1]);
      return tick ? tick[1].trim() : '';
    }
  }
  return '';
}

/** A TDD contract test's file in tasks.md: the backticked path on its `T-TEST-NN` line, '' when none, undefined when absent. */
function taskTestFile(text, id) {
  const line = String(text).split(/\r?\n/).find((l) => new RegExp(`^- \\[[ xX!]\\] ${id}\\b`).test(l));
  if (line === undefined) return undefined;
  const ticks = [...line.matchAll(/`([^`]+)`/g)];
  return ticks.length ? ticks[ticks.length - 1][1].trim() : '';
}

/** The spec case ids (C01…) on a T-TEST line of tasks.md. */
function taskCases(text, id) {
  const line = String(text).split(/\r?\n/).find((l) => new RegExp(`^- \\[[ xX!]\\] ${id}\\b`).test(l)) || '';
  return [...line.replace(/`[^`]*`/g, '').matchAll(/\bC\d+\b/g)].map((m) => m[0]);
}

function git(args) {
  const r = spawnSync('git', args, { encoding: 'utf8' });
  return { status: r.status, stdout: (r.stdout || '').trim(), stderr: (r.stderr || '').trim() };
}

function parse(args) {
  const opts = { lines: [], verify: [], red: [], partial: [], files: null };
  for (let i = 0; i < args.length; i += 1) {
    const a = args[i];
    if (a === '--help' || a === '-h') {
      process.stdout.write(USAGE.join('\n') + '\n');
      process.exit(0);
    }
    if (a === '--no-change') {
      opts.noChange = true;
      continue;
    }
    if (a === '--files') {
      opts.files = args.slice(i + 1);
      break;
    }
    const value = args[i + 1];
    if (!FLAGS.includes(a)) usage(`Unknown argument: ${a}`);
    if (value === undefined || FLAGS.includes(value) || ['--files', '--no-change', '--help', '-h'].includes(value)) usage(`${a} needs a value`);
    i += 1;
    if (a === '--line') opts.lines.push(value);
    else if (a === '--verify') opts.verify.push(value);
    else if (a === '--expect-red') opts.red.push(value);
    else if (a === '--partial') opts.partial.push(value);
    else if (a === '--tasks') opts.tasks = value;
    else if (a === '--feature-id') opts.featureId = value;
    else if (a === '--subject') opts.subject = value;
    else if (a === '--task-id') opts.taskId = value;
    else if (a === '--ledger') opts.ledger = value;
  }
  return opts;
}

// A task's complete line: its status is the script's, as BUILD_STATUS={STATUS}, and no other
// status word (`red`, `passing`, `green`) is written beside it by hand.
const COMPLETE = /^(T\d+|T-TEST-\d+): complete\b/;
const TEST_CASE = /^\+\s*((it|test)(\.\w+)*(\([^)]*\))?\s*\(|def test_|func Test|@Test\b)/;
const TEST_FILE = /(^|\/)(tests?|__tests__|specs?)\/|\.(test|spec)\.[a-z0-9]+$/i;
const STATUS_WORD = /\b(pass(es|ed|ing)?|red|partial|green|fail(s|ed|ing)?|broken)\b/i;

function run(argv) {
  const opts = parse(argv.slice(2));
  if (!opts.featureId) usage('--feature-id is required');
  if (!opts.subject || opts.subject.trim() === '') usage('--subject is required');
  if (opts.taskId !== undefined && opts.taskId === '') usage('--task-id must not be empty');
  if (opts.noChange) {
    if (opts.files) usage('--no-change takes no --files: it commits a task that changes no file');
    if (opts.red.length > 0) usage('--no-change cannot be a red phase: tests written first are files');
    if (/^T-TEST-\d+$/.test(opts.taskId || '')) usage(`--no-change cannot close ${opts.taskId}: a contract test is a file. Commit it with --expect-red and --files`);
    opts.files = [];
  } else {
    if (!opts.files || opts.files.length === 0) usage('--files needs at least one path, or --no-change for a task that changes no file');
    if (opts.files.some((f) => f === '')) usage('--files must not hold an empty path');
  }
  if (opts.lines.length > 0 && !opts.ledger) usage('--line needs --ledger');
  if (opts.ledger !== undefined && opts.ledger === '') usage('--ledger must not be empty');
  const commands = [...opts.verify, ...opts.red, ...opts.partial];
  if (commands.length === 0) usage('--verify is required: the build or test command that must pass first');
  if (commands.some((v) => v.trim() === '')) usage('--verify, --expect-red and --partial must not be empty');
  const weak = opts.verify.find((v) => WEAK_VERIFY.test(v.trim()));
  if (weak) usage(`--verify "${weak}" is a syntax check, not a verify: pass the build and the task's tests`);
  if (opts.taskId !== undefined && !SINGLE_TASK.test(opts.taskId)) usage(`--task-id "${opts.taskId}" names more than one task: one commit per task`);
  for (const line of opts.lines) {
    const id = LINE_TASK.exec(line);
    if (id && !opts.taskId) usage(`--line "${line}" is a task's: pass --task-id ${id[1]}, so the commit carries its Task-Id`);
    if (id && opts.taskId && id[1] !== opts.taskId) usage(`--line "${line}" is another task's: one commit per task`);
    if (/BUILD_STATUS=(?!\{STATUS\})/.test(line)) usage(`--line "${line}" writes its own status: write BUILD_STATUS={STATUS}, which the script fills in`);
    if (/^[a-z][a-z-]*: tests \(/.test(line)) {
      if (opts.noChange) usage(`--line "${line}" records an area's tests: commit the test files @test-agent wrote, never --no-change`);
      if (!opts.files || !opts.files.some((f) => TEST_FILE.test(f))) usage(`--line "${line}" records an area's tests, but no --files path is a test file`);
    }
    if (COMPLETE.test(line)) {
      if (!line.includes('BUILD_STATUS={STATUS}')) usage(`--line "${line}" closes a task without BUILD_STATUS={STATUS}: the status is the script's`);
      if (STATUS_WORD.test(line.replace('BUILD_STATUS={STATUS}', ''))) usage(`--line "${line}" writes a status by hand: BUILD_STATUS={STATUS} is the only status a complete line carries`);
    }
  }
  for (const line of opts.lines) {
    if (line === '' || line.includes('\n')) usage('a --line must be one non-empty line');
  }
  if (opts.tasks !== undefined) {
    if (!opts.taskId || !TASK_ID.test(opts.taskId)) usage('--tasks needs a T0N or T-TEST-NN --task-id');
    let text;
    try {
      text = fs.readFileSync(path.resolve(projectRoot(process.cwd()), opts.tasks), 'utf8');
    } catch {
      usage(`--tasks ${opts.tasks} cannot be read`);
    }
    if (opts.taskId.startsWith('T-TEST-')) {
      // A TDD contract test: its line names the test file, which the red phase must run.
      const file = taskTestFile(text, opts.taskId);
      if (file === undefined) usage(`${opts.taskId} is not a task of ${opts.tasks}`);
      if (file && !opts.red.some((c) => c.includes(file))) {
        usage(`${opts.taskId}'s test is \`${file}\`: pass --expect-red "<test runner> ${file}", a command that names that path`);
      }
      // Its spec cases: every C-id on the task's line must name a test in its file.
      const ids = taskCases(text, opts.taskId);
      if (file && ids.length) {
        let body = '';
        try {
          body = fs.readFileSync(path.resolve(projectRoot(process.cwd()), file), 'utf8');
        } catch {
          body = '';
        }
        // One test per case: a test-case line names exactly one case id, so one test cannot claim several.
        const named = body.split(/\r?\n/).filter((l) => TEST_CASE.test(`+${l}`)).map((l) => l.match(/\bC\d+\b/g) || []);
        const crowded = named.filter((found) => found.length > 1).map((found) => found.join('+'));
        if (crowded.length) usage(`\`${file}\` names several cases in one test (${crowded.join(', ')}): one test per case`);
        const absent = ids.filter((id) => !named.some((found) => found.includes(id)));
        if (absent.length) usage(`${opts.taskId} covers ${ids.join(', ')}, but \`${file}\` has no test named ${absent.join(', ')}: one test per case, its name starting with the case id`);
      }
    } else {
      const own = taskVerify(text, opts.taskId);
      if (own === undefined) usage(`${opts.taskId} is not a task of ${opts.tasks}`);
      if (own && !commands.some((c) => c.trim() === own)) {
        usage(`${opts.taskId}'s own Verify is \`${own}\`: pass it as --verify, --partial or --expect-red, not another filter`);
      }
    }
  }

  process.chdir(projectRoot(process.cwd()));

  // shell: true so `npm test` resolves on every platform; the command is the caller's own,
  // written out in the same call the engine's safety check already sees.
  const sh = (cmd) => spawnSync(cmd, { shell: true, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const tail = (v) => `${v.stdout || ''}${v.stderr || ''}`.trimEnd().split('\n').slice(-60).join('\n');
  for (const cmd of opts.verify) {
    const v = sh(cmd);
    if (v.status !== 0) {
      fail(`verify failed, nothing was staged or committed:\n${tail(v)}`,
        `RESULT=not-committed\nVERIFY_FAILED=${cmd}\nEXIT=${v.status === null ? 'signal' : v.status}\n`);
    }
  }
  for (const cmd of opts.red) {
    const v = sh(cmd);
    if (v.status === 0) {
      fail(`a red-phase test passed before its code exists: the test is wrong or the feature already exists. Nothing was staged:\n${tail(v)}`,
        `RESULT=not-committed\nVERIFY_UNEXPECTED_PASS=${cmd}\n`);
    }
  }
  let partialFailed = false;
  for (const cmd of opts.partial) {
    const v = sh(cmd);
    if (v.status !== 0) {
      partialFailed = true;
      process.stdout.write(`PARTIAL_FAILED=${cmd}\n`);
    }
  }
  const status = opts.red.length > 0 ? 'red' : partialFailed ? 'partial' : 'pass';

  const base = git(['rev-parse', 'HEAD']);
  if (base.status !== 0) fail(`git rev-parse HEAD failed: ${base.stderr}`);

  const present = opts.files.filter((f) => fs.existsSync(f));
  const skipped = opts.files.length - present.length;
  if (!opts.noChange && present.length === 0) fail('none of the --files exists in the tree; nothing to commit');

  if (present.length > 0) {
    const add = git(['add', '--', ...present]);
    if (add.status !== 0) fail(`git add failed: ${add.stderr}`);
  }

  const staged = git(['diff', '--cached', '--quiet']);
  if (opts.noChange && staged.status !== 0) fail('--no-change, but the index holds staged changes: commit them with --files');
  if (!opts.noChange && staged.status === 0) {
    fail('nothing staged: the files carry no change. A task that changes no file passes --no-change and no --files; never edit a file only to commit it');
  }

  // {ADDED}: the test cases this batch adds, counted from the staged diff of its test files.
  let added = 0;
  const testsLine = opts.lines.some((l) => /^[a-z][a-z-]*: tests \(/.test(l));
  if (testsLine) {
    const testPaths = present.filter((f) => TEST_FILE.test(f));
    const diff = git(['diff', '--cached', '-U0', '--', ...testPaths]);
    added = String(diff.stdout || '').split('\n').filter((l) => !l.startsWith('+++') && TEST_CASE.test(l)).length;
    if (added === 0) fail('the tests line has no new test case in the staged test files: @test-agent added none, which is a hard stop. Report it; do not record the area\'s tests');
  }

  const message = ['commit', '-q', '-m', opts.subject];
  if (opts.noChange) message.push('--allow-empty');
  if (opts.taskId) message.push('-m', `Task-Id: ${opts.taskId}`);
  message.push('-m', `Feature-Id: ${opts.featureId}`);
  const commit = git(message);
  if (commit.status !== 0) fail(`git commit failed: ${commit.stderr || commit.stdout}`);

  const head = git(['rev-parse', 'HEAD']);
  if (head.status !== 0) fail(`git rev-parse HEAD failed after the commit: ${head.stderr}`);

  const contract = `VERIFIED=${opts.verify.length + opts.red.length}\nSTATUS=${status}\nBASE=${base.stdout}\nHEAD=${head.stdout}\nSTAGED=${present.length}\nSKIPPED=${skipped}\n`;
  const outcome = `STATUS=${status}\nRESULT=committed\n`;
  if (opts.lines.length === 0) {
    process.stdout.write(contract + outcome);
    process.exit(0);
  }

  const lines = opts.lines.map((l) =>
    l.split('{BASE}').join(base.stdout).split('{HEAD}').join(head.stdout).split('{STATUS}').join(status).split('{ADDED}').join(String(added))
      .replace(/^([a-z][a-z-]*: tests \()\d+ added/, `$1${added} added`));
  const ledger = spawnSync(process.execPath, [path.join(__dirname, 'build-ledger.cjs'), opts.ledger, '--lines', ...lines], {
    encoding: 'utf8',
  });
  if (ledger.status !== 0) {
    fail(`the commit landed but build-ledger.cjs exited ${ledger.status}: ${(ledger.stderr || '').trim()}`,
      `${contract}STATUS=${status}\nRESULT=committed-ledger-refused\n`);
  }
  process.stdout.write(contract + (ledger.stdout || '') + outcome);
  process.exit(0);
}

if (require.main === module) {
  run(process.argv);
}

module.exports = { parse, projectRoot, taskVerify, taskTestFile, taskCases };
