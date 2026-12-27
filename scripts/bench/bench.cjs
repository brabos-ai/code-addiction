#!/usr/bin/env node
/**
 * bench.cjs — run Code Addiction end to end on a fixture project and record what it cost and
 * whether the result is right. Internal tooling: never shipped, never run by CI (it spends credit).
 *
 * One run:
 *   1. builds the release zip from THIS checkout (a temp copy, `scripts/build.js --package`, the
 *      directory list read from .github/workflows/release.yml);
 *   2. copies the fixture's project/ into a temp git repo with a local bare `origin`, and installs
 *      the zip there with the real CLI (`codeadd install --providers <p> --enable-feature agent-mode`);
 *   3. drives the flow headless, one session per command: every question is answered
 *      `recommended`, and standard/lean/hotfix end at the build's publish question (nothing is
 *      pushed to GitHub, /add-done and /add-pull-request never run); `full` declines publish to
 *      take the local merge route, runs /add-review and /add-done against the local bare `origin`
 *      with `gh` neutralized (`GH_BIN` -> `no-gh.cjs`), and never pushes to GitHub;
 *   4. runs the fixture's hidden acceptance tests and the project's own tests;
 *   5. appends one JSON line to the results file.
 *
 * Usage:
 *   node scripts/bench/bench.cjs --dry-run                     # the plan and the cost ceiling, runs nothing
 *   node scripts/bench/bench.cjs --provider claude --flow standard --runs 3
 *   node scripts/bench/bench.cjs --provider antigrav --model gemini-4-hydrogen-high --flow hotfix
 *
 * Options (defaults in brackets):
 *   --provider claude|antigrav [claude]        --fixture <name> [notes-api]   --task <id> [first for the flow]
 *   --flow standard|lean|hotfix|full [standard] --runs <n> [1]                --model <id> [provider default]
 *   --max-turns <n> [150]                 --max-budget-usd <usd per call> [5, Claude only]
 *   --max-answers <n per command> [6]     --call-timeout-min <n> [60]   --out <file> [.bench/results.jsonl]
 *   --keep                                keep the temp folders and print where they are
 *
 * Prerequisites: `npm --prefix cli ci` in this checkout (the CLI and adm-zip), git, and the provider
 * CLI logged in (`claude`, or `agy` per agent-mode/harnesses/antigravity.md).
 * Exit codes: 0 every run finished (whatever its outcome), 1 a run could not be set up, 2 usage error.
 */

'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createRequire } = require('node:module');
const { pathToFileURL } = require('node:url');
const lib = require('./lib.cjs');

const REPO = path.resolve(__dirname, '..', '..');
const FIXTURES = path.join(__dirname, 'fixtures');
const DEFAULTS = {
  provider: 'claude', fixture: 'notes-api', task: null, flow: 'standard', runs: 1, model: null,
  'max-turns': 150, 'max-budget-usd': 5, 'max-answers': 6, 'call-timeout-min': 60,
  out: path.join(REPO, '.bench', 'results.jsonl'), keep: false, 'dry-run': false,
};
const NUMERIC = new Set(['runs', 'max-turns', 'max-budget-usd', 'max-answers', 'call-timeout-min']);
const BOOLEAN = new Set(['keep', 'dry-run']);

function parseArgs(argv) {
  const opts = { ...DEFAULTS };
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i].replace(/^--/, '');
    if (!argv[i].startsWith('--') || !(key in DEFAULTS)) throw new Error(`Unknown option: ${argv[i]}`);
    if (BOOLEAN.has(key)) {
      opts[key] = true;
      continue;
    }
    const value = argv[++i];
    if (value === undefined) throw new Error(`--${key} needs a value`);
    opts[key] = NUMERIC.has(key) ? Number(value) : value;
    if (NUMERIC.has(key) && !(opts[key] > 0)) throw new Error(`--${key} must be a positive number`);
  }
  if (!lib.PROVIDERS[opts.provider]) throw new Error(`--provider must be one of: ${Object.keys(lib.PROVIDERS).join(', ')}`);
  lib.flowCommands(opts.flow);
  return opts;
}

function loadTask(fixture, taskId, flow) {
  const file = path.join(FIXTURES, fixture, 'tasks.json');
  if (!fs.existsSync(file)) throw new Error(`No fixture "${fixture}" (missing ${path.relative(REPO, file)})`);
  const { tasks } = JSON.parse(fs.readFileSync(file, 'utf8'));
  const id = taskId || Object.keys(tasks).find((k) => tasks[k].flows.includes(flow));
  const task = tasks[id];
  if (!task) throw new Error(`No task "${taskId}" in fixture "${fixture}" for flow "${flow}"`);
  if (!task.flows.includes(flow)) throw new Error(`Task "${id}" does not run with flow "${flow}" (flows: ${task.flows.join(', ')})`);
  return { id, ...task };
}

function run(cmd, args, options = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, shell: false, ...options });
  if (r.error) throw new Error(`${cmd} ${args[0] || ''}: ${r.error.message}`);
  return r;
}

function must(cmd, args, options) {
  const r = run(cmd, args, options);
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ').slice(0, 120)} exited ${r.status}\n${r.stderr || r.stdout}`);
  return r;
}

function candidateInfo() {
  const sha = must('git', ['rev-parse', 'HEAD'], { cwd: REPO }).stdout.trim();
  const dirty = must('git', ['status', '--porcelain'], { cwd: REPO }).stdout.trim() !== '';
  const version = JSON.parse(fs.readFileSync(path.join(REPO, 'cli', 'package.json'), 'utf8')).version;
  return { sha, dirty, version };
}

/** Build the release zip from this checkout, in a throwaway copy (the --package build rewrites files). */
function buildCandidate(work, version) {
  const requireCli = createRequire(path.join(REPO, 'cli', 'package.json'));
  let AdmZip;
  try {
    AdmZip = requireCli('adm-zip');
  } catch {
    throw new Error('adm-zip is not installed. Run `npm --prefix cli ci` first.');
  }
  const copy = path.join(work, 'candidate');
  const files = must('git', ['ls-files', '-co', '--exclude-standard', '-z'], { cwd: REPO }).stdout.split('\0').filter(Boolean);
  for (const rel of files) {
    const src = path.join(REPO, rel);
    if (!fs.existsSync(src) || fs.statSync(src).isDirectory()) continue;
    fs.mkdirSync(path.dirname(path.join(copy, rel)), { recursive: true });
    fs.copyFileSync(src, path.join(copy, rel));
  }
  fs.symlinkSync(path.join(REPO, 'cli', 'node_modules'), path.join(copy, 'cli', 'node_modules'), 'junction');
  must(process.execPath, ['scripts/build.js', '--package'], { cwd: copy });

  const { dirs, files: single } = lib.parseReleasePackaging(fs.readFileSync(path.join(REPO, '.github', 'workflows', 'release.yml'), 'utf8'));
  const zip = new AdmZip();
  for (const dir of dirs) {
    const abs = path.join(copy, 'framwork', dir);
    if (fs.existsSync(abs)) zip.addLocalFolder(abs, `framwork/${dir}`);
  }
  for (const file of single) {
    const abs = path.join(copy, 'framwork', file);
    if (fs.existsSync(abs)) zip.addLocalFile(abs, path.posix.dirname(`framwork/${file}`));
  }
  const zipPath = path.join(work, `code-addiction-v${version}.zip`);
  zip.writeZip(zipPath);
  return { copy, zipPath };
}

const GIT_ID = ['-c', 'user.name=codeadd-bench', '-c', 'user.email=bench@users.noreply.github.com'];

function setupProject(work, opts, candidate, version) {
  const project = path.join(work, 'project');
  fs.cpSync(path.join(FIXTURES, opts.fixture, 'project'), project, { recursive: true });
  const origin = path.join(work, 'origin.git');
  if (!path.isAbsolute(origin) || /:\/\//.test(origin)) throw new Error(`Refusing non-local origin: ${origin}`);
  must('git', ['init', '--bare', '-q', origin]);
  must('git', ['init', '-q', '-b', 'main'], { cwd: project });
  must('git', ['config', 'user.name', 'codeadd-bench'], { cwd: project });
  must('git', ['config', 'user.email', 'bench@users.noreply.github.com'], { cwd: project });
  must('git', ['add', '-A'], { cwd: project });
  must('git', [...GIT_ID, 'commit', '-q', '-m', 'chore: fixture baseline'], { cwd: project });
  must('git', ['remote', 'add', 'origin', origin], { cwd: project });
  must('git', ['push', '-q', '-u', 'origin', 'main'], { cwd: project });

  const preload = pathToFileURL(path.join(__dirname, 'local-release.mjs')).href;
  must(process.execPath, [
    path.join(candidate.copy, 'cli', 'bin', 'codeadd.js'), 'install',
    '--providers', lib.PROVIDERS[opts.provider].installKey, '--enable-feature', 'agent-mode', '--version', `v${version}`,
  ], {
    cwd: project,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, CODEADD_BENCH_ZIP: candidate.zipPath, NODE_OPTIONS: `--import=${preload}` },
  });
  lib.installCliShim(project, path.join(candidate.copy, 'cli', 'bin', 'codeadd.js'));
  lib.pointMcpAtCandidate(project, path.join(candidate.copy, 'cli', 'bin', 'codeadd.js'));
  must('git', ['add', '-A'], { cwd: project });
  must('git', [...GIT_ID, 'commit', '-q', '-m', 'chore: install codeadd', '--allow-empty'], { cwd: project });
  must('git', ['push', '-q'], { cwd: project });
  return project;
}

function parseEnvelope(stdout) {
  const text = String(stdout).trim();
  try {
    return JSON.parse(text);
  } catch {
    const lastLine = text.split('\n').filter(Boolean).pop() || '';
    try {
      return JSON.parse(lastLine);
    } catch {
      return null;
    }
  }
}

/** Framework files the model read with the Read tool, from Claude Code's transcripts. Best effort. */
function claudeReads(project, sessions) {
  const base = path.join(os.homedir(), '.claude', 'projects');
  if (!fs.existsSync(base)) return null;
  const isFramework = (p) => typeof p === 'string' && p.startsWith(project) && /[\\/]\.(claude|codeadd)[\\/]/.test(p);
  const collect = (file, into) => {
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
      let entry;
      try {
        entry = JSON.parse(line);
      } catch {
        continue;
      }
      const content = entry && entry.message && entry.message.content;
      if (!Array.isArray(content)) continue;
      for (const c of content) {
        if (c && c.type === 'tool_use' && c.name === 'Read' && isFramework(c.input && c.input.file_path)) into.push(c.input.file_path);
      }
    }
  };
  const main = [];
  const sub = [];
  let found = false;
  for (const dir of fs.readdirSync(base)) {
    for (const session of sessions) {
      const file = path.join(base, dir, `${session}.jsonl`);
      if (fs.existsSync(file)) {
        found = true;
        collect(file, main);
      }
      const subDir = path.join(base, dir, session, 'subagents');
      if (fs.existsSync(subDir)) for (const f of fs.readdirSync(subDir)) if (f.endsWith('.jsonl')) collect(path.join(subDir, f), sub);
    }
  }
  if (!found) return null;
  const size = (list) => list.reduce((sum, p) => sum + (fs.existsSync(p) ? fs.statSync(p).size : 0), 0);
  return {
    main_files: [...new Set(main)].map((p) => path.relative(project, p)).sort(),
    main_bytes: size(main),
    subagent_reads: sub.length,
    subagent_bytes: size(sub),
  };
}

function driveFlow(project, opts, task) {
  const provider = lib.PROVIDERS[opts.provider];
  const schemaPath = path.join(project, '.codeadd', 'agent-mode', 'result.schema.json');
  const schemaText = fs.readFileSync(schemaPath, 'utf8');
  let extraEnv = {};
  if (opts.flow === 'full') {
    const remoteUrl = must('git', ['remote', 'get-url', 'origin'], { cwd: project }).stdout.trim();
    if (!path.isAbsolute(remoteUrl) || /:\/\//.test(remoteUrl)) {
      throw new Error(`Refusing --flow full on non-local origin: ${remoteUrl}`);
    }
    extraEnv = {
      GH_BIN: path.join(__dirname, 'no-gh.cjs'),
      GH_TOKEN: '',
      GITHUB_TOKEN: '',
      GH_ENTERPRISE_TOKEN: '',
      GH_CONFIG_DIR: path.join(path.dirname(project), 'no-gh-config'),
    };
  }
  const steps = [];
  let prompt = lib.firstPrompt(opts.flow, task.prompt);
  let stageIndex = 0;
  let session = null;
  let answers = 0;
  let outcome = null;

  while (!outcome) {
    const started = Date.now();
    const r = run(provider.bin, lib.providerArgs({
      provider: opts.provider, prompt, session, schemaText, schemaPath, model: opts.model,
      maxTurns: opts['max-turns'], maxBudgetUsd: opts.provider === 'claude' ? opts['max-budget-usd'] : null,
    }), { cwd: project, timeout: opts['call-timeout-min'] * 60 * 1000, env: { ...process.env, ...provider.env, ...extraEnv } });
    const envelope = parseEnvelope(r.stdout);
    const m = lib.envelopeMetrics(opts.provider, envelope);
    const deniedLines = String(r.stderr || '').split('\n').filter((l) => /denied|not allowed|permission/i.test(l)).length;
    steps.push({
      stage: lib.flowCommands(opts.flow)[stageIndex], prompt: prompt.slice(0, 200), exit: r.status,
      wall_ms: Date.now() - started, stderr_denials: deniedLines, ...m,
      status: m.result && m.result.status,
      reason: m.result && m.result.reason ? String(m.result.reason).slice(0, 500) : null,
      next_step: m.result && m.result.next_step ? String(m.result.next_step).slice(0, 300) : null,
      result: undefined,
    });
    const action = envelope ? lib.nextAction({ flow: opts.flow, stageIndex, result: m.result, answers, maxAnswers: opts['max-answers'] })
      : { kind: 'end', outcome: r.signal ? 'timeout' : 'no-envelope' };
    if (action.kind === 'answer') {
      prompt = action.prompt;
      session = m.session;
      answers += 1;
    } else if (action.kind === 'command') {
      prompt = action.prompt;
      stageIndex = action.stageIndex;
      session = null;
      answers = 0;
    } else {
      outcome = action.outcome;
    }
  }
  return { steps, outcome };
}

function testsIn(cwd, files, env) {
  // NODE_TEST_CONTEXT would make a nested runner report to a parent instead of printing TAP.
  const base = Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'NODE_TEST_CONTEXT'));
  const r = run(process.execPath, ['--test', '--test-reporter=tap', ...files], { cwd, env: { ...base, ...env } });
  return lib.tapSummary(`${r.stdout}\n${r.stderr}`);
}

function plan(opts, task) {
  const calls = lib.maxCalls(opts.flow, opts['max-answers']);
  const ceiling = opts.provider === 'claude' ? `US$ ${(calls * opts['max-budget-usd'] * opts.runs).toFixed(2)}` : 'no per-call cap on this provider';
  const note = opts.flow === 'full'
    ? '(local merge route; no push to GitHub, /add-pull-request never runs)'
    : '(ends at the publish question; /add-done and /add-pull-request never run)';
  return [
    `BENCH_PLAN provider=${opts.provider} fixture=${opts.fixture} task=${task.id} flow=${opts.flow} runs=${opts.runs}`,
    `commands: ${lib.flowCommands(opts.flow).map((c) => `/${c}`).join(' -> ')} ${note}`,
    `first prompt: ${lib.firstPrompt(opts.flow, task.prompt).slice(0, 160)}...`,
    `worst case: ${lib.maxCalls(opts.flow, opts['max-answers'])} calls per run; spend ceiling ${ceiling}`,
    `results: ${path.relative(REPO, opts.out)}`,
  ].join('\n');
}

function main(argv) {
  let opts;
  let task;
  try {
    opts = parseArgs(argv);
    task = loadTask(opts.fixture, opts.task, opts.flow);
  } catch (err) {
    console.error(err.message);
    return 2;
  }
  console.log(plan(opts, task));
  if (opts['dry-run']) return 0;

  const info = candidateInfo();
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'codeadd-bench-'));
  let code = 0;
  try {
    const candidate = buildCandidate(work, info.version);
    fs.mkdirSync(path.dirname(opts.out), { recursive: true });
    for (let i = 1; i <= opts.runs; i++) {
      const runDir = fs.mkdtempSync(path.join(work, `run${i}-`));
      const project = setupProject(runDir, opts, candidate, info.version);
      const { steps, outcome } = driveFlow(project, opts, task);
      const acceptanceDir = path.join(FIXTURES, opts.fixture, 'acceptance');
      const record = {
        v: 1,
        at: new Date().toISOString(),
        candidate: info,
        provider: opts.provider,
        model: opts.model,
        fixture: opts.fixture,
        task: task.id,
        flow: opts.flow,
        run: i,
        outcome,
        totals: lib.totals(steps),
        acceptance: testsIn(acceptanceDir, task.acceptance, { BENCH_PROJECT_DIR: project }),
        own_tests: testsIn(project, [], {}),
        framework_reads: opts.provider === 'claude' ? claudeReads(project, [...new Set(steps.map((s) => s.session).filter(Boolean))]) : null,
        steps,
      };
      fs.appendFileSync(opts.out, `${JSON.stringify(record)}\n`);
      const t = record.totals;
      console.log(`RUN ${i}: outcome=${outcome} acceptance=${record.acceptance.pass}/${(record.acceptance.pass || 0) + (record.acceptance.fail || 0)} ` +
        `cost_usd=${t.cost_usd} turns=${t.turns} input_tokens=${t.input_tokens}${opts.keep ? ` project=${project}` : ''}`);
      const last = steps[steps.length - 1];
      const expectedOutcome = opts.flow === 'full' ? 'done' : 'reached-publish';
      if (last && outcome !== expectedOutcome) {
        if (last.reason) console.log(`  ${last.stage} ${last.status}: ${last.reason}`);
        if (last.session) console.log(`  why, call by call: node scripts/bench/transcript.cjs ${last.session}`);
      }
      for (const s of steps) for (const d of s.denied || []) console.log(`  denied in ${s.stage}: ${d}`);
    }
  } catch (err) {
    console.error(`BENCH_SETUP_FAILED ${err.message}`);
    code = 1;
  } finally {
    if (opts.keep) console.log(`KEPT ${work}`);
    else fs.rmSync(work, { recursive: true, force: true });
  }
  return code;
}

module.exports = { parseArgs, loadTask, plan, parseEnvelope };

if (require.main === module) process.exitCode = main(process.argv.slice(2));
