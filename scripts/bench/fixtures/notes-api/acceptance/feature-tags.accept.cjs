'use strict';

// Acceptance for the "tags" feature task (tasks.json). Hidden from the agent.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { withServer, post } = require('./helpers.cjs');

test('a note keeps the tags it was created with, trimmed, lowercased and without duplicates', async () => {
  await withServer(async (base) => {
    const res = await post(base, { title: 'Tagged', tags: [' Work ', 'work', 'Ideas'] });
    assert.equal(res.status, 201);
    const note = await res.json();
    assert.deepEqual([...note.tags].sort(), ['ideas', 'work']);
  });
});

test('a note created without tags has an empty tag list', async () => {
  await withServer(async (base) => {
    const note = await (await post(base, { title: 'Plain' })).json();
    assert.deepEqual(note.tags, []);
  });
});

test('GET /notes?tag= returns only the notes with that tag, matched case-insensitively', async () => {
  await withServer(async (base) => {
    await post(base, { title: 'A', tags: ['work'] });
    await post(base, { title: 'B', tags: ['home'] });
    await post(base, { title: 'C', tags: ['Work', 'home'] });
    const list = await (await fetch(`${base}/notes?tag=WORK`)).json();
    assert.deepEqual(list.map((n) => n.title).sort(), ['A', 'C']);
  });
});

test('GET /notes without a tag filter still lists every note', async () => {
  await withServer(async (base) => {
    await post(base, { title: 'A', tags: ['work'] });
    await post(base, { title: 'B' });
    const list = await (await fetch(`${base}/notes`)).json();
    assert.equal(list.length, 2);
  });
});

test('tags that are not a list of non-empty strings are rejected with 400', async () => {
  await withServer(async (base) => {
    for (const tags of ['work', [''], ['  '], [1], [null]]) {
      const res = await post(base, { title: 'Bad', tags });
      assert.equal(res.status, 400, `tags ${JSON.stringify(tags)}`);
    }
  });
});
