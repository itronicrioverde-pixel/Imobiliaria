import { readFileSync, mkdirSync, writeFileSync, copyFileSync, readdirSync } from 'node:fs';

const output = new URL('../dist/', import.meta.url);
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
if (!html.includes("import('./firebase-leads-v2.js')") || !html.includes("$('#adminView').hidden=true")) {
  throw new Error('A versão pública segura do site não foi encontrada.');
}
mkdirSync(output, { recursive: true });
writeFileSync(new URL('index.html', output), html);
copyFileSync(new URL('../firebase-leads.js', import.meta.url), new URL('firebase-leads.js', output));
copyFileSync(new URL('../firebase-leads.js', import.meta.url), new URL('firebase-leads-v2.js', output));
writeFileSync(new URL('robots.txt', output), 'User-agent: *\nDisallow: /\n');
const allowed = new Set(['index.html', 'firebase-leads.js', 'firebase-leads-v2.js', 'robots.txt']);
const extra = readdirSync(output).filter(name => !allowed.has(name));
if (extra.length) throw new Error(`Arquivos inesperados em dist/: ${extra.join(', ')}`);
console.log(`Site preparado para hospedagem (${Buffer.byteLength(html)} bytes)`);
