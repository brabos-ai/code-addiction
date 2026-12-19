'use strict';

const http = require('node:http');
const { createStore } = require('./notes');

function send(res, status, payload) {
  const body = payload === undefined ? '' : JSON.stringify(payload);
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(body);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

/** Build the HTTP server. Each server has its own store. */
function createServer() {
  const store = createStore();

  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const parts = url.pathname.split('/').filter(Boolean);

    if (parts[0] !== 'notes') return send(res, 404, { error: 'not found' });

    if (parts.length === 1 && req.method === 'GET') {
      return send(res, 200, store.list());
    }

    if (parts.length === 1 && req.method === 'POST') {
      let input;
      try {
        input = await readJson(req);
      } catch {
        return send(res, 400, { error: 'invalid json' });
      }
      if (typeof input.title !== 'string' || input.title.trim() === '') {
        return send(res, 400, { error: 'title is required' });
      }
      return send(res, 201, store.create({ title: input.title.trim(), body: input.body }));
    }

    if (parts.length === 2 && req.method === 'GET') {
      const note = store.get(parts[1]);
      return send(res, 200, note ?? undefined);
    }

    return send(res, 405, { error: 'method not allowed' });
  });
}

module.exports = { createServer };

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  createServer().listen(port, () => console.log(`notes-api on http://localhost:${port}`));
}
