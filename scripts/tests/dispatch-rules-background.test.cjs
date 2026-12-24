'use strict';
// Headless runs must keep going inside the turn when an engine launches a subagent in the
// background, and continue from the ledger if a background result arrives after an early stop.
// Static read of the product source files — nothing here writes in the checkout.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..');
const DISPATCH_RULES = path.join(
  root,
  'framwork',
  '.codeadd',
  'skills',
  'add--subagent-driven-development',
  'references',
  'dispatch-rules.md',
);
const ADD_BUILD = path.join(root, 'framwork', '.codeadd', 'commands', 'add-build.md');

function foregroundSection(text) {
  const start = text.indexOf('## Foreground Only');
  assert.notEqual(start, -1, 'missing Foreground Only heading');
  const next = text.indexOf('\n## ', start + 1);
  return next === -1 ? text.slice(start) : text.slice(start, next);
}

test('dispatch-rules Foreground Only covers forced background launch and late background results', () => {
  const section = foregroundSection(fs.readFileSync(DISPATCH_RULES, 'utf8'));
  const lower = section.toLowerCase();

  assert.match(lower, /engines?.*background.*even when foreground/, 'notes engines can run a subagent in background even when foreground is requested');
  assert.match(lower, /keep working inside the same turn until.*result arrives/, 'requires staying in the same turn until result arrives');
  assert.match(lower, /closing or the result/, 'forbids writing closing or result while pending');
  assert.match(lower, /not the end of the run/, 'states a late background result is not the end of the run');
  assert.match(lower, /continue.*remaining steps.*ledger/, 'directs continuing remaining steps from the ledger');
  assert.match(lower, /"stopped".*real hard stop/, 'reserves "stopped" for a real hard stop');
});

test('add-build pre-dispatch line requires foreground, no turn ending pending, and continue on late background result', () => {
  const text = fs.readFileSync(ADD_BUILD, 'utf8');
  const line = text.split('\n').find((l) => l.includes('**Before any dispatch in this command:**'));
  assert.ok(line, 'missing Before any dispatch line in add-build.md');
  assert.ok(
    line.includes('{{skill:add--subagent-driven-development/references/dispatch-rules.md}}'),
    'line must reference dispatch-rules.md',
  );
  assert.ok(
    line.includes('agents run in the foreground and no turn ends with work pending'),
    'line must include the foreground and no-turn-ends wording',
  );
  assert.match(
    line.toLowerCase(),
    /background result.*arrives later.*continue, not stop/,
    'line must state a late background result means continue, not stop',
  );
});
