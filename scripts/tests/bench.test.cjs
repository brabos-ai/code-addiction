const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '../..');
const lib = require(path.join(root, 'scripts', 'bench', 'lib.cjs'));
const benchScript = path.join(root, 'scripts', 'bench', 'bench.cjs');
const fixture = path.join(root, 'scripts', 'bench', 'fixtures', 'notes-api');
// A nested `node --test` reports to its parent runner instead of printing TAP unless this is unset.
const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'NODE_TEST_CONTEXT'));

test('the release packaging list is read from release.yml and covers the core and the Claude tree', () => {
  const { dirs, files } = lib.parseReleasePackaging(fs.readFileSync(path.join(root, '.github', 'workflows', 'release.yml'), 'utf8'));
  for (const d of ['.codeadd/scripts', '.codeadd/agent-mode', '.claude', '.agents', '.antigravity']) assert.ok(dirs.includes(d), d);
  assert.ok(files.includes('.codeadd/injection-points.json'));
  assert.throws(() => lib.parseReleasePackaging('no loop here'), /packaging loop/);
});

test('a done stage moves to the next command of the flow, by its next_step or by the work id', () => {
  const viaNext = lib.nextAction({ flow: 'standard', stageIndex: 0, answers: 0, maxAnswers: 6, result: { status: 'done', next_step: '/add-plan 0003F' } });
  assert.deepEqual(viaNext, { kind: 'command', prompt: '/add-plan 0003F', stageIndex: 1 });
  const viaId = lib.nextAction({ flow: 'lean', stageIndex: 0, answers: 0, maxAnswers: 6, result: { status: 'done', next_step: '/add-plan 0003F', branch: 'feature/0003F-tags' } });
  assert.deepEqual(viaId, { kind: 'command', prompt: '/add-build 0003F', stageIndex: 1 });
  const noId = lib.nextAction({ flow: 'standard', stageIndex: 0, answers: 0, maxAnswers: 6, result: { status: 'done', next_step: 'nothing' } });
  assert.deepEqual(noId, { kind: 'end', outcome: 'no-work-id' });
});

test('questions are answered with "recommended" until the cap, and the run ends at the publish question', () => {
  const ask = { status: 'needs-approval', reason: 'two open questions', next_step: '1. pick a store' };
  assert.deepEqual(lib.nextAction({ flow: 'standard', stageIndex: 1, answers: 0, maxAnswers: 2, result: ask }), { kind: 'answer', prompt: 'recommended' });
  assert.deepEqual(lib.nextAction({ flow: 'standard', stageIndex: 1, answers: 2, maxAnswers: 2, result: ask }), { kind: 'end', outcome: 'too-many-questions' });
  const publish = { status: 'needs-approval', reason: 'publish the branch and open the PR?', next_step: '1. push' };
  assert.deepEqual(lib.nextAction({ flow: 'standard', stageIndex: 2, answers: 0, maxAnswers: 6, result: publish }), { kind: 'end', outcome: 'reached-publish' });
});

test('the benchmark never runs /add-done or /add-pull-request, and stops on stopped, failed or a missing result', () => {
  const done = { status: 'done', next_step: '/add-done 0003F' };
  assert.deepEqual(lib.nextAction({ flow: 'standard', stageIndex: 2, answers: 0, maxAnswers: 6, result: done }), { kind: 'end', outcome: 'done' });
  assert.deepEqual(lib.nextAction({ flow: 'standard', stageIndex: 0, answers: 0, maxAnswers: 6, result: { status: 'done', next_step: '/add-pull-request' } }), { kind: 'end', outcome: 'done' });
  assert.deepEqual(lib.nextAction({ flow: 'hotfix', stageIndex: 0, answers: 0, maxAnswers: 6, result: { status: 'stopped' } }), { kind: 'end', outcome: 'stopped' });
  assert.deepEqual(lib.nextAction({ flow: 'hotfix', stageIndex: 0, answers: 0, maxAnswers: 6, result: null }), { kind: 'end', outcome: 'no-result' });
  assert.ok(lib.NEVER.has('add-done') && lib.NEVER.has('add-pull-request'));
});

test('a resumed Claude session is counted once, by its last call', () => {
  const steps = [
    { session: 's1', cost_usd: 1, turns: 10, duration_ms: 5, input_tokens: 100, cache_read_tokens: null, output_tokens: 7 },
    { session: 's1', cost_usd: 1.5, turns: 2, duration_ms: 5, input_tokens: 50, cache_read_tokens: null, output_tokens: 3 },
    { session: 's2', cost_usd: 2, turns: 4, duration_ms: 5, input_tokens: 10, cache_read_tokens: null, output_tokens: 1 },
  ];
  const t = lib.totals(steps);
  assert.equal(t.cost_usd, 3.5);
  assert.equal(t.turns, 16);
  assert.equal(t.sessions, 2);
  assert.equal(t.cache_read_tokens, null);
});

test('envelope metrics read each provider\'s session field and leave unreported numbers null', () => {
  const c = lib.envelopeMetrics('claude', { session_id: 'abc', total_cost_usd: 0.4, num_turns: 3, usage: { input_tokens: 9 }, structured_output: { status: 'done' } });
  assert.equal(c.session, 'abc');
  assert.equal(c.cost_usd, 0.4);
  assert.equal(c.output_tokens, null);
  const a = lib.envelopeMetrics('antigrav', { conversation_id: 'conv', structured_output: { status: 'done' } });
  assert.equal(a.session, 'conv');
  assert.equal(a.cost_usd, null);
});

test('provider arguments: Claude takes the schema text and a spend cap, Antigravity the schema path', () => {
  const base = { prompt: '/add-new x', schemaText: '{"a":1}', schemaPath: '/p/schema.json', model: null, maxTurns: 50 };
  const c = lib.providerArgs({ ...base, provider: 'claude', session: 's1', maxBudgetUsd: 5 });
  assert.equal(c[c.indexOf('--json-schema') + 1], '{"a":1}');
  assert.equal(c[c.indexOf('--max-budget-usd') + 1], '5');
  assert.equal(c[c.indexOf('--resume') + 1], 's1');
  assert.ok(!c.includes('--continue') && !c.includes('-c'), 'never resumes by recency');
  assert.ok(!c.some((a) => /bypassPermissions|dangerously/.test(a)));
  assert.ok(c.includes('Bash(npx codeadd:*)'), 'the graph search runs without an approval');
  assert.ok(!c.includes('Bash(npx:*)'), 'npx stays limited to the CLI');
  assert.ok(c.includes('Bash(npx --no-install codeadd:*)') && c.includes('mcp__codeadd-docs'), 'both routes to the graph search are allowed');
  const a = lib.providerArgs({ ...base, provider: 'antigrav', session: 'conv', maxBudgetUsd: null });
  assert.equal(a[a.indexOf('--json-schema') + 1], '/p/schema.json');
  assert.equal(a[a.indexOf('--conversation') + 1], 'conv');
  assert.throws(() => lib.providerArgs({ ...base, provider: 'nope' }), /Unknown provider/);
});

test('node --test summaries parse, and a missing summary is null', () => {
  assert.deepEqual(lib.tapSummary('ok 1\n# tests 3\n# pass 2\n# fail 1\n'), { pass: 2, fail: 1 });
  assert.deepEqual(lib.tapSummary('crashed'), { pass: null, fail: null });
  // The spec reporter, the default on newer Node (26 prints this when no reporter is forced).
  assert.deepEqual(lib.tapSummary('\u2714 a (1ms)\n\u2139 tests 7\n\u2139 pass 5\n\u2139 fail 2\n'), { pass: 5, fail: 2 });
});

test('the fixture: tasks name acceptance files that exist, and the unchanged project fails the feature acceptance', () => {
  const { tasks } = JSON.parse(fs.readFileSync(path.join(fixture, 'tasks.json'), 'utf8'));
  for (const [id, task] of Object.entries(tasks)) {
    for (const f of task.acceptance) assert.ok(fs.existsSync(path.join(fixture, 'acceptance', f)), `${id}: ${f}`);
    for (const flow of task.flows) assert.ok(lib.FLOWS[flow], `${id}: ${flow}`);
  }
  const r = spawnSync(process.execPath, ['--test', '--test-reporter=tap', 'feature-tags.accept.cjs', 'bug-404.accept.cjs'], {
    cwd: path.join(fixture, 'acceptance'),
    env: { ...cleanEnv(), BENCH_PROJECT_DIR: path.join(fixture, 'project') },
    encoding: 'utf8',
  });
  const { pass, fail } = lib.tapSummary(r.stdout);
  assert.ok(fail > 0, 'the baseline project must not already satisfy the tasks');
  assert.ok(pass > 0, 'the regression checks pass on the baseline');
});

test('--dry-run prints the plan and the spend ceiling and runs nothing', () => {
  const r = spawnSync(process.execPath, [benchScript, '--dry-run', '--flow', 'lean', '--runs', '2', '--max-budget-usd', '1', '--max-answers', '1'], { cwd: root, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /BENCH_PLAN provider=claude fixture=notes-api task=tags flow=lean runs=2/);
  assert.match(r.stdout, /spend ceiling US\$ 8\.00/);
  const bad = spawnSync(process.execPath, [benchScript, '--flow', 'nope'], { cwd: root, encoding: 'utf8' });
  assert.equal(bad.status, 2);
});

test('a refused call and a failed Bash call are both visible after a run', () => {
  const m = lib.envelopeMetrics('claude', { session_id: 's', permission_denials: [{ tool_name: 'Bash', tool_input: { command: 'node .codeadd/scripts/build-ledger.cjs "$L" "Preflight: x"' } }] });
  assert.deepEqual(m.denied, ['Bash: node .codeadd/scripts/build-ledger.cjs "$L" "Preflight: x"']);
  assert.deepEqual(lib.envelopeMetrics('claude', { session_id: 's' }).denied, []);

  const entries = [
    { type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'node a.cjs' } }] } },
    { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1', is_error: true, content: [{ type: 'text', text: 'Usage: a.cjs\n  LINE' }] }] } },
    { type: 'assistant', message: { content: [{ type: 'tool_use', id: 't2', name: 'Read', input: { file_path: '/x' } }, { type: 'tool_use', id: 't3', name: 'Bash', input: { command: 'git status' } }] } },
    { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't3', content: 'clean' }] } },
    { type: 'assistant', message: { content: [{ type: 'text', text: 'Stopping: the ledger write failed.' }] } },
  ];
  assert.deepEqual(lib.bashTrail(entries), [
    { command: 'node a.cjs', error: true, output: 'Usage: a.cjs LINE' },
    { command: 'git status', error: false, output: 'clean' },
  ]);
  assert.equal(lib.lastAssistantText(entries), 'Stopping: the ledger write failed.');
});

test('transcript.cjs refuses a missing session id and reports a session it cannot find', () => {
  const script = path.join(root, 'scripts', 'bench', 'transcript.cjs');
  assert.equal(spawnSync(process.execPath, [script], { encoding: 'utf8' }).status, 2);
  const home = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'bench-home-'));
  const r = spawnSync(process.execPath, [script, 'nope'], { encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home } });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /No transcript for session nope/);
});

test('Claude Code runs with background work turned off, so nothing outlives the turn', () => {
  assert.equal(lib.PROVIDERS.claude.env.CLAUDE_CODE_DISABLE_BACKGROUND_TASKS, '1');
  assert.deepEqual(lib.PROVIDERS.antigrav.env, {});
  const harness = fs.readFileSync(path.join(root, 'agent-mode', 'harnesses', 'claude-code.md'), 'utf8');
  assert.match(harness, /CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1/);
});

test('npx codeadd in the fixture runs the candidate CLI, and the shim stays out of git', () => {
  const os = require('node:os');
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-shim-'));
  spawnSync('git', ['init', '-q'], { cwd: project });
  const cli = path.join(project, 'fake-cli.js');
  fs.writeFileSync(cli, "console.log('CANDIDATE ' + process.argv.slice(2).join(' '));\n");
  const shim = lib.installCliShim(project, cli);
  const r = spawnSync(shim, ['mcp', '--corpus=docs'], { encoding: 'utf8' });
  assert.equal(r.stdout.trim(), 'CANDIDATE mcp --corpus=docs');
  lib.installCliShim(project, cli);
  const exclude = fs.readFileSync(path.join(project, '.git', 'info', 'exclude'), 'utf8');
  assert.equal(exclude.match(/^\/node_modules\/$/gm).length, 1, 'excluded once, even when run twice');
  const status = spawnSync('git', ['status', '--porcelain'], { cwd: project, encoding: 'utf8' }).stdout;
  assert.ok(!/node_modules/.test(status), status);
});

test('the installed docs MCP server runs the candidate CLI, not a published release', () => {
  const os = require('node:os');
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-mcp-'));
  assert.equal(lib.pointMcpAtCandidate(project, '/c/cli/bin/codeadd.js'), false, 'no .mcp.json, nothing to do');
  const other = { command: 'npx', args: ['-y', 'other'] };
  fs.writeFileSync(path.join(project, '.mcp.json'), JSON.stringify({ mcpServers: {
    'codeadd-docs': { command: 'npx', args: ['-y', 'codeadd@9.9.9', 'mcp', '--corpus=docs'] }, other,
  } }));
  assert.equal(lib.pointMcpAtCandidate(project, '/c/cli/bin/codeadd.js'), true);
  const after = JSON.parse(fs.readFileSync(path.join(project, '.mcp.json'), 'utf8')).mcpServers;
  assert.equal(after['codeadd-docs'].command, process.execPath);
  assert.deepEqual(after['codeadd-docs'].args, ['/c/cli/bin/codeadd.js', 'mcp', '--corpus=docs']);
  assert.deepEqual(after.other, other, 'other servers are left alone');
});

test('measure counts each tool call once and a turn per assistant message, as the slices compared them', () => {
  const measure = require(path.join(root, 'scripts', 'bench', 'measure.cjs'));
  const call = (id, name, command) => ({ type: 'tool_use', id, name, input: command ? { command } : {} });
  const msg = (id, content) => ({ message: { id, role: 'assistant', content } });
  const entries = [
    msg('m1', [call('a', 'Bash', 'node .codeadd/scripts/batch-commit.cjs --verify "npm test" --files x')]),
    msg('m1', [call('a', 'Bash', 'node .codeadd/scripts/batch-commit.cjs --verify "npm test" --files x')]),
    msg('m2', [call('b', 'Bash', 'node .codeadd/scripts/build-ledger.cjs f --lines a'), call('c', 'Read')]),
    msg('m3', [call('d', 'Agent'), call('e', 'Agent')]),
    { message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'a' }] } },
  ];
  const m = measure.measureEntries(entries);
  assert.equal(m.toolTurns, 3);
  assert.equal(m.singleCallTurns, 1);
  assert.equal(m.subagents, 2);
  assert.deepEqual(m.scripts, { 'build-ledger.cjs': 1, 'batch-commit.cjs': 1 });
  assert.deepEqual(m.shapes, ['Bash:batch-commit.cjs', 'Bash:build-ledger.cjs + Read', 'Agent + Agent']);
  assert.equal(measure.parseArgs(['--last', '0']), null);
  assert.equal(measure.parseArgs(['--last', '5', '--stage', 'add-plan']).last, 5);
});

test('measure counts a resumed session once: the last step carries its running cost', () => {
  const measure = require(path.join(root, 'scripts', 'bench', 'measure.cjs'));
  const steps = [
    { stage: 'add-new', session: 's1', cost_usd: 0.24, turns: 12 },
    { stage: 'add-new', session: 's1', cost_usd: 0.39, turns: 7 },
    { stage: 'add-new', session: 's2', cost_usd: 0.1, turns: 3 },
  ];
  assert.equal(Number(measure.sessionCost(steps).toFixed(2)), 0.49);
});

test('measure --tokens splits a session into its main thread and its subagents, each message once', () => {
  const measure = require(path.join(root, 'scripts', 'bench', 'measure.cjs'));
  const usage = (n) => ({ input_tokens: n, cache_creation_input_tokens: 10 * n, cache_read_input_tokens: 100 * n, output_tokens: n });
  const entries = [
    { timestamp: '1', message: { id: 'm1', role: 'assistant', usage: usage(1), content: [{ type: 'tool_use', id: 'a', name: 'Agent', input: { subagent_type: 'architecture-agent' } }] } },
    { timestamp: '1', message: { id: 'm1', role: 'assistant', usage: usage(1), content: [{ type: 'tool_use', id: 'r', name: 'Read', input: { file_path: '/x/.codeadd/skills/a.md' } }] } },
    { timestamp: '2', message: { id: 'm2', role: 'assistant', usage: usage(2), content: [{ type: 'tool_use', id: 'r2', name: 'Read', input: { file_path: '/x/.codeadd/skills/a.md' } }] } },
    { timestamp: '3', isSidechain: true, agentId: 'z', message: { id: 's1', role: 'assistant', usage: usage(5), content: [] } },
  ];
  const t = measure.threadsOf(null, entries);
  assert.deepEqual(measure.tokensOf(t.main), { turns: 2, input: 3, cacheWrite: 30, cacheRead: 300, output: 3 });
  assert.equal(t.subagents.length, 1);
  assert.equal(t.subagents[0].name, 'architecture-agent');
  assert.equal(measure.tokensOf(t.subagents[0].entries).input, 5);
  assert.deepEqual(measure.readsOf(t.main), { '.codeadd/skills/a.md': 2 });
  assert.equal(measure.parseArgs(['--tokens', '--stage', 'add-plan']).tokens, true);
});
