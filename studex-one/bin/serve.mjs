#!/usr/bin/env node
// Standalone Studex One server: the UI at / and the API at /api/one.
// Inside the Agent OS, server/index.js mounts the same API and the live agent feed.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createStore } from '../lib/store.js';
import { ROOT } from '../lib/sources.js';
import { createHandler } from '../server/handler.js';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };

export function startServer({ port = Number(process.env.PORT) || 4100, host = '127.0.0.1', store = createStore({ logDir: path.join(ROOT, 'logs') }) } = {}) {
  const api = createHandler(store);
  const publicDir = path.join(ROOT, 'public');
  const server = createServer(async (req, res) => {
    if (req.url.startsWith('/api/one')) {
      req.url = req.url.slice('/api/one'.length) || '/';
      return api(req, res);
    }
    let rel;
    try {
      rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    } catch {
      res.statusCode = 400;
      return res.end('Bad request');
    }
    const file = path.normalize(path.join(publicDir, rel === '/' ? 'index.html' : rel));
    if (!file.startsWith(publicDir + path.sep)) { res.statusCode = 403; return res.end(); }
    try {
      const body = await readFile(file);
      res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
      res.end(body);
    } catch {
      res.statusCode = 404;
      res.end('Not found');
    }
  });
  return new Promise((resolve) => server.listen(port, host, () => resolve(server)));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const s = await startServer();
  const { port } = s.address();
  console.log(`Studex One running at http://127.0.0.1:${port} (local only)`);
}
