'use strict';

// Acceptance for the "missing note" hotfix task (tasks.json). Hidden from the agent.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { withServer, post } = require('./helpers.cjs');

test('GET /notes/:id for an id that does not exist answers 404 with an error body', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/notes/999`);
    assert.equal(res.status, 404);
    assert.deepEqual(await res.json(), { error: 'not found' });
  });
});

test('GET /notes/:id for an existing note still answers 200 with the note', async () => {
  await withServer(async (base) => {
    const note = await (await post(base, { title: 'Here' })).json();
    const res = await fetch(`${base}/notes/${note.id}`);
    assert.equal(res.status, 200);
    assert.equal((await res.json()).title, 'Here');
  });
});
