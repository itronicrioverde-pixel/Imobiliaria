import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const files = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/firebase-leads.js': ['firebase-leads.js', 'text/javascript; charset=utf-8'],
  '/robots.txt': ['robots.txt', 'text/plain; charset=utf-8'],
};

createServer(async (request, response) => {
  const item = files[new URL(request.url, 'http://localhost').pathname];
  if (!item) { response.writeHead(404); response.end(); return; }
  try {
    const content = await readFile(new URL(`../dist/${item[0]}`, import.meta.url));
    response.writeHead(200, { 'content-type': item[1] });
    response.end(content);
  } catch {
    response.writeHead(500);
    response.end();
  }
}).listen(8765, '127.0.0.1', () => console.log('Prévia em http://127.0.0.1:8765'));
