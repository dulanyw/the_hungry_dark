import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('./web/', import.meta.url));
const port = Number(process.env.HUNGRY_DARK_PORT || 18427);
const types = new Map([
  ['.html', 'text/html; charset=utf-8'], ['.css', 'text/css; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'], ['.wav', 'audio/wav'], ['.png', 'image/png']
]);

/** Serve only known static asset types from the public web directory. */
async function serve(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  let name;
  try {
    name = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    res.writeHead(400).end();
    return;
  }
  const path = resolve(root, '.' + (name === '/' ? '/index.html' : name));
  const type = types.get(extname(path));
  if (!path.startsWith(resolve(root) + sep) || !type) {
    res.writeHead(404).end();
    return;
  }
  try {
    const file = await stat(path);
    if (!file.isFile()) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, {
      'Content-Type': type, 'Content-Length': file.size, 'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff'
    });
    if (req.method === 'HEAD') res.end();
    else createReadStream(path).on('error', error => res.destroy(error)).pipe(res);
  } catch {
    res.writeHead(404).end();
  }
}

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('HUNGRY_DARK_PORT must be an integer from 1 to 65535.');
}
const server = createServer(serve);
server.on('error', error => {
  process.exitCode = 1;
  console.error('Unable to serve The Hungry Dark on port ' + port + ' (' + error.code + ').');
});
server.listen(port, '127.0.0.1', () => console.log('The Hungry Dark is at http://127.0.0.1:' + port));
