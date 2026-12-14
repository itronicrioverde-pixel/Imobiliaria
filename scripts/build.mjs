// Prepara a pasta dist/ que vai para o Firebase Hosting e confere se nada perigoso foi junto.
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, readdirSync, statSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const out = new URL('../dist/', import.meta.url);
const read = p => readFileSync(new URL(p, root), 'utf8');

const html = read('index.html');
const site = read('js/site.js');
const db = read('js/db.js');
const rules = read('firestore.rules');

const fail = msg => { throw new Error('Build interrompido: ' + msg); };
if (/data:image\/[a-z]+;base64,[A-Za-z0-9+/=]{2000}/.test(html)) fail('há imagem gigante dentro do index.html; use a pasta img/.');
if (!html.includes('js/site.js') || !html.includes('id="loginView"')) fail('index.html incompleto.');
if (/localStorage\.(get|set)Item/.test(site)) fail('o site voltou a guardar dados só no navegador (localStorage).');
const email = db.match(/ADMIN_EMAIL = '([^']+)'/)?.[1];
if (!email || !rules.includes(`'${email}'`)) fail('o e-mail do admin em js/db.js e em firestore.rules não é o mesmo.');

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
writeFileSync(new URL('index.html', out), html);
for (const dir of ['css', 'js', 'img']) cpSync(new URL(dir + '/', root), new URL(dir + '/', out), { recursive: true });
writeFileSync(new URL('robots.txt', out), 'User-agent: *\nDisallow: /\n');

let total = 0;
const walk = d => { for (const n of readdirSync(d)) { const p = new URL(n, d); const st = statSync(p); if (st.isDirectory()) walk(new URL(n + '/', d)); else total += st.size; } };
walk(out);
console.log(`Site preparado em dist/ (página ${Math.round(Buffer.byteLength(html) / 1024)} KB, total ${(total / 1048576).toFixed(1)} MB)`);
