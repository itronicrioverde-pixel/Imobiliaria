import { readFileSync, mkdirSync, writeFileSync, readdirSync, existsSync, unlinkSync } from 'node:fs';

const output = new URL('../dist/', import.meta.url);
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
if (html.includes('firebase-leads.js') || html.includes('firebase-leads-v2.js')) {
  throw new Error('O site ainda faz referência ao banco de dados.');
}
mkdirSync(output, { recursive: true });
for (const name of ['firebase-leads.js', 'firebase-leads-v2.js']) {
  const file = new URL(name, output);
  if (existsSync(file)) unlinkSync(file);
}
writeFileSync(new URL('index.html', output), html);
writeFileSync(new URL('robots.txt', output), 'User-agent: *\nDisallow: /\n');
const extra = readdirSync(output).filter(name => !['index.html', 'robots.txt'].includes(name));
if (extra.length) throw new Error(`Arquivos inesperados em dist/: ${extra.join(', ')}`);
console.log(`Site original preparado para hospedagem (${Buffer.byteLength(html)} bytes)`);
