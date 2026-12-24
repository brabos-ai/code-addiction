'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../src/server');

async function withServer(fn) {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(base);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('POST /notes creates a note and GET /notes lists it', async () => {
  await withServer(async (base) => {
    const created = await fetch(`${base}/notes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'First', body: 'hello' }),
    });
    assert.equal(created.status, 201);
    const note = await created.json();
    assert.equal(note.title, 'First');

    const list = await (await fetch(`${base}/notes`)).json();
    assert.deepEqual(list.map((n) => n.id), [note.id]);
  });
});

test('POST /notes without a title answers 400', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/notes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ body: 'no title' }),
    });
    assert.equal(res.status, 400);
  });
});

test('GET /notes/:id answers the note', async () => {
  await withServer(async (base) => {
    const created = await (
      await fetch(`${base}/notes`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'Find me' }),
      })
    ).json();
    const res = await fetch(`${base}/notes/${created.id}`);
    assert.equal(res.status, 200);
    assert.equal((await res.json()).title, 'Find me');
  });
});
