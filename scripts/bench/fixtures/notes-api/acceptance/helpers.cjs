'use strict';

// Hidden acceptance helpers. The benchmark copies only project/ into the run, so the agent never
// sees this folder. BENCH_PROJECT_DIR points at the project the agent worked on.
const path = require('node:path');

function projectServer() {
  const dir = process.env.BENCH_PROJECT_DIR;
  if (!dir) throw new Error('BENCH_PROJECT_DIR is not set');
  return require(path.join(dir, 'src', 'server.js')).createServer();
}

async function withServer(fn) {
  const server = projectServer();
  await new Promise((resolve) => server.listen(0, resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(base);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

function post(base, body) {
  return fetch(`${base}/notes`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

module.exports = { withServer, post };
