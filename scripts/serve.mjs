#!/usr/bin/env node
/**
 * Serve the repository as a plugin market index over local HTTP.
 *
 * The Harness fetches an index with `redirect: "error"`, so this server never
 * redirects: a directory request is a 404, and every file is sent with an
 * explicit content type. Responses are `no-store`, so an edited `index.json` is
 * picked up on the next refresh.
 *
 *   node scripts/serve.mjs            # http://127.0.0.1:8765/index.json
 *   node scripts/serve.mjs --port 9000
 */

import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const portFlag = args.indexOf('--port');
const port = portFlag === -1 ? 8765 : Number(args[portFlag + 1]);
const host = '127.0.0.1';

const TYPES = new Map([
  ['.json', 'application/json; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.webp', 'image/webp'],
  ['.md', 'text/markdown; charset=utf-8'],
  ['.txt', 'text/plain; charset=utf-8'],
]);

const send = (response, status, type, body) => {
  response.writeHead(status, {
    'content-type': type,
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  });
  response.end(body);
};

const server = createServer(async (request, response) => {
  const { pathname } = new URL(request.url ?? '/', `http://${host}:${String(port)}`);
  let file;
  try {
    file = normalize(join(root, decodeURIComponent(pathname)));
  } catch {
    send(response, 400, 'text/plain; charset=utf-8', 'bad request\n');
    return;
  }
  if (file !== root && !file.startsWith(root + sep)) {
    send(response, 403, 'text/plain; charset=utf-8', 'forbidden\n');
    return;
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    send(response, 405, 'text/plain; charset=utf-8', 'method not allowed\n');
    return;
  }
  try {
    const info = await stat(file);
    if (!info.isFile()) {
      send(response, 404, 'text/plain; charset=utf-8', 'not found\n');
      console.log(`404 ${pathname}`);
      return;
    }
    const body = await readFile(file);
    const type = TYPES.get(extname(file).toLowerCase()) ?? 'application/octet-stream';
    send(response, 200, type, request.method === 'HEAD' ? '' : body);
    console.log(`200 ${pathname}`);
  } catch {
    send(response, 404, 'text/plain; charset=utf-8', 'not found\n');
    console.log(`404 ${pathname}`);
  }
});

server.listen(port, host, () => {
  console.log(`serving ${root}`);
  console.log(`index   http://${host}:${String(port)}/index.json`);
  console.log('press Ctrl+C to stop');
});
