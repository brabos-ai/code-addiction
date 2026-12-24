#!/usr/bin/env node
'use strict';
/**
 * build-ledger.cjs — Append lines to a feature's build ledger, creating the
 * file with its identity header when absent.
 *
 * Native port of build-ledger.sh (F10, product layer). Dependencies: Node
 * built-ins only. No shell; git only to check a task's complete line and an area's tests line.
 *
 * Usage: node .codeadd/scripts/build-ledger.cjs <LEDGER_FILE> <LINE> [FEATURE_ID] [PLAN_PATH]
 *        node .codeadd/scripts/build-ledger.cjs <LEDGER_FILE> --lines <LINE> [<LINE>...]
 * Output: KEY=VALUE lines — LEDGER=<path exactly as given>, CREATED=true|false,
 *         LINES=<entries after the header>. The --lines form adds APPENDED=<n>.
 *
 * THE --lines FORM writes every line a step produced in ONE call (a task's
 * `complete` line with its deferred minors, the pre-flight rows, the final
 * review with its head). Each line passes the same checks as the single form,
 * and ALL are checked before anything is written: one bad line writes none.
 * The identity header, when this call creates the file, is derived from the
 * ledger's directory. `--lines` is only an option in the second position.
 * Exit:   0 on success. 2 ONLY on CLI misuse — including a LINE that starts with
 *         `Final review:` and is outside the grammar `Final review: passed|ruled N|
 *         blocked N (after review-NNN)`, or that names a NNN other than the highest
 *         review-NNN.md of the feature. 1 only when the filesystem
 *         refuses the write — a ruling that silently fails to land is worse
 *         than a loud failure, so this one case does not exit 0.
 *
 * THE REVIEW NUMBER IS THE SCRIPT'S, NOT THE CALLER'S: a verdict written bare
 * (`Final review: passed`) gets ` (after review-NNN)` appended, where NNN is the
 * highest review-NNN.md at the feature root (`000` when there is none). The root
 * is the ledger's directory, or the epic's directory when the ledger sits in
 * `<epic>/subfeatures/<SF>/`, where /add-review writes its reports. A verdict that
 * names a different NNN is refused: it would cite a review that does not exist,
 * or hide one that does.
 *
 * A TASK'S `complete` LINE IS PROVED BY ITS COMMITS: `T0N: complete (commits BASE..HEAD, …)`,
 * or `T-TEST-NN: complete (…)` for a TDD contract test,
 * is appended only when BASE..HEAD holds at least one commit and every commit in it carries the
 * trailer `Task-Id: T0N`, as batch-commit.cjs writes it. A line naming another task's commits,
 * an empty range or a hash git does not know exits 2 and writes nothing: a task cannot be
 * marked done by hand on top of a commit that was not its own.
 *
 * AN AREA'S `tests` LINE IS PROVED THE SAME WAY, by commits carrying `Task-Id: <area>`. In a TDD
 * build (tasks.md beside the ledger has T-TEST-NN tasks) `<area>: validated (` needs that area's
 * `tests` line first: the validator judges a range that already holds the tests.
 *
 * A PUBLISH ANSWER NEEDS ITS QUESTION: `Publish: declined|pr-opened|no-gh` is appended only after
 * an earlier call wrote `Publish asked: <offer>` with no answer since. Both in one call exit 2.
 *
 * IT IS A LOG, NOT A SET: the same line twice appends twice. De-duplicating
 * would erase "fix round 1" followed by "fix round 2" of the same finding, and
 * would hide that a task was re-entered after a crash.
 *
 * THE IDENTITY HEADER is written once, on creation only. FEATURE_ID and
 * PLAN_PATH are optional; when omitted they are derived from the ledger's own
 * directory (`<docs root>/features/<ID>/build-ledger.md` → id `0003F-signup`, plan
 * `<dir>/plan.md`). Once the file exists they are IGNORED: the header is never
 * rewritten, because a ledger whose identity changes mid-build is a ledger
 * that cannot be trusted.
 *
 * THE PATH IS DERIVED POSIX-STYLE. `LEDGER=` prints the argument verbatim, and
 * the default PLAN_PATH is `<dirname as posix>/plan.md`, matching what the
 * shell emitted under the documented forward-slash form. Backslashes are only
 * normalised for that derivation, never in the printed contract.
 *
 * NO IMPORT-TIME I/O OR EXIT: every side effect lives inside run(), reached
 * only when this file is executed as the entry point.
 */

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { DOC_SCHEMA_VERSION } = require('./docs-root.cjs');

const FINAL_REVIEW_GRAMMAR = 'Final review: passed|ruled N|blocked N (after review-NNN)';
const FINAL_REVIEW_LINE = /^Final review: (passed|ruled [0-9]+|blocked [0-9]+) \(after review-([0-9]{3})\)$/;
const FINAL_REVIEW_BARE = /^Final review: (passed|ruled [0-9]+|blocked [0-9]+)$/;

/** The feature root a ledger belongs to: its own directory, or the epic's for a subfeature ledger. */
function reviewRoot(ledgerDir) {
  const parent = posixDirname(ledgerDir);
  return posixBasename(parent) === 'subfeatures' ? posixDirname(parent) : ledgerDir;
}

/** The highest review-NNN.md at a feature root, `000` when there is none or it cannot be read. */
function highestReview(root) {
  let best = 0;
  let names = [];
  try {
    names = fs.readdirSync(root);
  } catch {
    names = [];
  }
  for (const name of names) {
    const m = /^review-([0-9]{3})\.md$/.exec(name);
    if (m && Number.parseInt(m[1], 10) > best) best = Number.parseInt(m[1], 10);
  }
  return String(best).padStart(3, '0');
}

const USAGE = [
  'Usage: build-ledger.cjs <LEDGER_FILE> <LINE> [FEATURE_ID] [PLAN_PATH]',
  '  LEDGER_FILE  <docs root>/features/<ID>/build-ledger.md, or <SF_DIR>/build-ledger.md on an epic',
  '  LINE         one event, one line — must not be empty and must not contain a newline',
  '  FEATURE_ID   optional; defaults to the ledger directory\'s name',
  '  PLAN_PATH    optional; defaults to <ledger directory>/plan.md',
  '   or: build-ledger.cjs <LEDGER_FILE> --lines <LINE> [<LINE>...]',
  '  --lines      every line a step produced, in one call; one bad line writes none',
];

/** Misuse: print usage to stderr and exit 2. No success contract is printed. */
function usage() {
  process.stderr.write(USAGE.join('\n') + '\n');
  process.exit(2);
}

/** A refused filesystem write is loud: `ERROR=` to stderr and exit 1. */
function fail(reason) {
  process.stderr.write(`ERROR=${reason}\n`);
  process.exit(1);
}

/**
 * POSIX dirname over a path whose separators were normalised to `/`, so the
 * derived default identity stays forward-slash on every platform.
 */
function posixDirname(p) {
  return path.posix.dirname(p.replace(/\\/g, '/'));
}

function posixBasename(p) {
  return path.posix.basename(p);
}

/**
 * Count entries only: line 1 is the header, line 2 is the blank line under it.
 * Mirrors `awk 'NR > 2 && $0 != "" { n++ } END { print n + 0 }'`; an unreadable
 * file yields 0 rather than a failure (the shell swallowed awk's stderr too).
 */
function countEntries(content) {
  // A leading frontmatter block is not part of the entries (and a legacy file has none).
  const body = String(content).replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '');
  const lines = body.split('\n');
  let n = 0;
  for (let i = 2; i < lines.length; i += 1) {
    if (lines[i] !== '') n += 1;
  }
  return n;
}

/**
 * One event, checked: returns the line as it will be written, or exits 2.
 * Every check runs BEFORE any directory or file is touched.
 */
function checkLine(line, ledgerDir) {
  // An empty line is not an event: appending it would put a blank row in an append-only log.
  if (line === '') usage();

  // One line per event is the whole shape. A multi-line LINE would break every
  // reader that counts entries or resumes from the last one.
  if (line.includes('\n')) usage();

  // A `Final review:` verdict outside the grammar lands silently and breaks
  // converge-gates much later, at /add-done. Refused here, before any write.
  // `Final review head:` does not start with `Final review:`, so it passes.
  if (line.startsWith('Final review:')) {
    const nnn = highestReview(reviewRoot(ledgerDir));
    if (FINAL_REVIEW_BARE.test(line)) line = `${line} (after review-${nnn})`;
    const m = FINAL_REVIEW_LINE.exec(line);
    if (!m) {
      process.stderr.write(`Expected ${FINAL_REVIEW_GRAMMAR}\n`);
      usage();
    }
    if (m[2] !== nnn) {
      process.stderr.write(`Expected (after review-${nnn}): the highest review-NNN.md of this feature is ${nnn}. Write the verdict bare and the number is added.\n`);
      usage();
    }
  }
  return line;
}

const COMPLETE_LINE = /^(T\d+|T-TEST-\d+): complete \(commits ([0-9a-f]{7,40})\.\.([0-9a-f]{7,40})\b/;

/** A task's complete line must name a range whose every commit carries that task's Task-Id. */
function checkComplete(line) {
  const m = COMPLETE_LINE.exec(line);
  if (!m) return;
  const [, id, base, head] = m;
  const log = spawnSync('git', ['log', '--format=%B%x00', `${base}..${head}`], { encoding: 'utf8' });
  const bodies = log.status === 0 ? log.stdout.split('\0').map((b) => b.trim()).filter(Boolean) : [];
  const trailer = new RegExp(`^Task-Id:\\s*${id}\\s*$`, 'm');
  if (bodies.length === 0 || !bodies.every((b) => trailer.test(b))) {
    process.stderr.write(
      `${id}: complete names ${base}..${head}, which is not a range of commits carrying Task-Id: ${id}. ` +
        'Only batch-commit.cjs closes a task: commit the task through it.\n',
    );
    usage();
  }
}

// AN AREA'S TESTS ARE PROVED BY THEIR COMMIT: `<area>: tests (…, commits BASE..HEAD, …)` is the
// line batch-commit writes after @test-agent's batch; every commit in the range must carry
// `Task-Id: <area>`. A tests line without a range, or naming another task's commits, exits 2.
const TESTS_LINE = /^([a-z][a-z-]*): tests \(/;
const TESTS_RANGE = /commits ([0-9a-f]{7,40})\.\.([0-9a-f]{7,40})\b/;

function checkTests(line) {
  const m = TESTS_LINE.exec(line);
  if (!m) return;
  const r = TESTS_RANGE.exec(line);
  const area = m[1];
  let ok = false;
  if (r) {
    const log = spawnSync('git', ['log', '--format=%B%x00', `${r[1]}..${r[2]}`], { encoding: 'utf8' });
    const bodies = log.status === 0 ? log.stdout.split('\0').map((b) => b.trim()).filter(Boolean) : [];
    const trailer = new RegExp(`^Task-Id:\\s*${area}\\s*$`, 'm');
    ok = bodies.length > 0 && bodies.every((b) => trailer.test(b));
  }
  if (!ok) {
    process.stderr.write(
      `${area}: tests needs a range of commits carrying Task-Id: ${area}. Only batch-commit.cjs writes it, ` +
        `after @test-agent's batch (--task-id ${area}), with the test files the agent wrote.\n`,
    );
    usage();
  }
}

/** True when a review-package file of exactly BASE..HEAD exists in a _build beside the ledger or above it. */
function packageExists(ledgerFile, base, head) {
  const short = (ref) => {
    const r = spawnSync('git', ['rev-parse', '--short', ref], { encoding: 'utf8' });
    return r.status === 0 ? r.stdout.trim() : null;
  };
  const b = short(base);
  const h = short(head);
  if (!b || !h) return false;
  let dir = path.dirname(ledgerFile);
  for (let up = 0; up < 3; up += 1) {
    if (fs.existsSync(path.join(dir, '_build', `review-package-${b}-${h}.md`))) return true;
    dir = path.dirname(dir);
  }
  return false;
}

/** `X..HEAD` in a validated line becomes `X..<short hash>`, so the ledger keeps a range git can read later. */
function resolveHead(line) {
  if (!VALIDATED_LINE.test(line) || !/commits [0-9a-f]{7,40}\.\.HEAD\b/.test(line)) return line;
  const r = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' });
  return r.status === 0 ? line.replace(/(commits [0-9a-f]{7,40}\.\.)HEAD\b/, `$1${r.stdout.trim()}`) : line;
}

// TESTS BEFORE THE VALIDATOR: when the tasks.md beside the ledger has TDD tasks, an
// `<area>: validated (` line needs an `<area>: tests (` line already in the ledger, so the
// validator judged a range that holds the area's tests.
const VALIDATED_LINE = /^([a-z][a-z-]*): validated \(/;

function checkValidatedAfterTests(lines, ledgerFile) {
  let tasks = '';
  try {
    tasks = fs.readFileSync(path.join(path.dirname(ledgerFile), 'tasks.md'), 'utf8');
  } catch {
    return;
  }
  if (!/^## TDD\s*$/m.test(tasks) || !/^- \[[ xX!]\] T-TEST-\d+\b/m.test(tasks)) return;
  let written = '';
  try {
    written = fs.readFileSync(ledgerFile, 'utf8');
  } catch {
    written = '';
  }
  const seen = written.split(/\r?\n/);
  for (const line of lines) {
    const m = VALIDATED_LINE.exec(line);
    if (m) {
      const tests = seen.filter((l) => l.startsWith(`${m[1]}: tests (`)).pop();
      if (!tests) {
        process.stderr.write(
          `${m[1]}: validated comes after ${m[1]}: tests in a TDD build. The plan's T-TEST-NN commits are not that ` +
          `line: dispatch @test-agent, commit its batch, ` +
            `then run the area validator again over the whole range.\n`,
        );
        usage();
      }
      const t = TESTS_RANGE.exec(tests);
      const v = TESTS_RANGE.exec(line);
      const isAncestor = (a, b) => spawnSync('git', ['merge-base', '--is-ancestor', a, b]).status === 0;
      if (!t || !v || !isAncestor(t[2], v[2]) || !isAncestor(v[1], t[1])) {
        process.stderr.write(
          `${m[1]}: validated must judge a range that holds the tests commit${t ? ` ${t[2]}` : ''}. Package ` +
            `review-package.cjs <AREA_BASE> HEAD again, after the tests commit, and re-run the validator.\n`,
        );
        usage();
      }
      if (!packageExists(ledgerFile, v[1], v[2])) {
        process.stderr.write(
          `${m[1]}: validated names ${v[1]}..${v[2]}, but no review package of that range exists. Run ` +
            `review-package.cjs ${v[1]} ${v[2]} <FEATURE_DIR>/_build, dispatch the validator on it, then write the line.\n`,
        );
        usage();
      }
    }
    seen.push(line);
  }
}

// THE PUBLISH ANSWER FOLLOWS ITS QUESTION: `Publish: declined|pr-opened|no-gh` records what the
// user answered, so it needs a `Publish asked: <offer>` line already in the ledger, from an
// earlier call, with no answer after it. The two never go in one call. `on-main` and `pr-updated`
// ask nothing. The script cannot see the answer itself: it only refuses an answer with no question.
const PUBLISH_ANSWER = /^Publish: (declined|pr-opened|no-gh)\b/;
const PUBLISH_ASKED = /^Publish asked: \S/;

function checkPublish(lines, ledgerFile) {
  if (!lines.some((l) => PUBLISH_ANSWER.test(l))) return;
  if (lines.some((l) => PUBLISH_ASKED.test(l))) {
    process.stderr.write('Publish asked: and its answer never go in one call: append the question, ask, then append the answer.\n');
    usage();
  }
  let pending = false;
  try {
    for (const l of fs.readFileSync(ledgerFile, 'utf8').split(/\r?\n/)) {
      if (PUBLISH_ASKED.test(l)) pending = true;
      else if (PUBLISH_ANSWER.test(l)) pending = false;
    }
  } catch {
    pending = false;
  }
  if (!pending) {
    process.stderr.write('A Publish: answer needs the question first: append "Publish asked: <what you offer>", ask the user, and append the answer only after they reply.\n');
    usage();
  }
}

function run(argv) {
  const args = argv.slice(2);
  const batch = args.length >= 2 && args[1] === '--lines';

  // [ "$#" -ge 2 ] && [ "$#" -le 4 ] || usage — the --lines form takes one line or more.
  if (batch ? args.length < 3 : args.length < 2 || args.length > 4) usage();

  const LEDGER_FILE = args[0];
  const FEATURE_ID = !batch && args[2] !== undefined ? args[2] : '';
  const PLAN_PATH = !batch && args[3] !== undefined ? args[3] : '';

  // An empty ledger path is not a target.
  if (LEDGER_FILE === '') usage();

  const LEDGER_DIR = posixDirname(LEDGER_FILE);
  const LINES = (batch ? args.slice(2) : [args[1]]).map((line) => resolveHead(checkLine(line, LEDGER_DIR)));
  for (const line of LINES) checkComplete(line);
  for (const line of LINES) checkTests(line);
  checkValidatedAfterTests(LINES, LEDGER_FILE);
  checkPublish(LINES, LEDGER_FILE);

  // mkdir -p, then fail loudly if the directory still cannot exist.
  try {
    fs.mkdirSync(LEDGER_DIR, { recursive: true });
  } catch (err) {
    fail(`Cannot create directory ${LEDGER_DIR}`);
  }

  let created = false;

  // Creation-only identity: only consulted when the file is absent.
  if (!fs.existsSync(LEDGER_FILE) || !fs.statSync(LEDGER_FILE).isFile()) {
    const id = FEATURE_ID !== '' ? FEATURE_ID : posixBasename(LEDGER_DIR);
    const plan = PLAN_PATH !== '' ? PLAN_PATH : `${LEDGER_DIR}/plan.md`;

    try {
      // A file this script creates starts with the minimal frontmatter; one that exists is never rewritten.
      fs.writeFileSync(
        LEDGER_FILE,
        `---\ntype: build-ledger\nschema: ${DOC_SCHEMA_VERSION}\n---\n\n# Build ledger — feature: ${id} — plan: ${plan}\n\n`,
      );
    } catch (err) {
      fail(`Cannot write ${LEDGER_FILE}`);
    }
    created = true;
  }

  // appendFileSync never builds a format string from the line: a ruling reads
  // "100% of `UserDto.name` uses %s", and the line is content byte-for-byte.
  // One append for the whole batch, so a step's lines land together.
  try {
    fs.appendFileSync(LEDGER_FILE, LINES.map((line) => `${line}\n`).join(''));
  } catch (err) {
    fail(`Cannot append to ${LEDGER_FILE}`);
  }

  let lines = 0;
  try {
    lines = countEntries(fs.readFileSync(LEDGER_FILE, 'utf8'));
  } catch (err) {
    lines = 0;
  }

  process.stdout.write(
    `LEDGER=${LEDGER_FILE}\nCREATED=${created ? 'true' : 'false'}\nLINES=${lines}\n${batch ? `APPENDED=${LINES.length}\n` : ''}`,
  );
  process.exit(0);
}

if (require.main === module) {
  run(process.argv);
}

module.exports = { run, usage, fail, countEntries, posixDirname, reviewRoot, highestReview };
