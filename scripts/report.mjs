// Resume a saída de um teste como aviso no GitHub (aparece na página do commit).
import { readFileSync } from 'node:fs';
const [title, file, status] = process.argv.slice(2);
let text = '';
try { text = readFileSync(file, 'utf8'); } catch { text = '(sem log)'; }
const lines = text.split('\n').filter(l => l.trim() && !/^\s*(i |⚠|⬢)/.test(l));
const body = (status === 'ok' ? lines.filter(l => /✓|passaram|passos OK/.test(l)) : lines.slice(-70)).join('\n');
const enc = s => s.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
console.log(`::${status === 'ok' ? 'notice' : 'error'} title=${title}::${enc(body.slice(-20000))}`);
