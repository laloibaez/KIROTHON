/**
 * Verifica contraste WCAG (mínimo 4.5:1) leyendo los tokens de src/styles/tokens.css.
 * Uso: node scripts/contrast.cjs   (sale con código 1 si alguna pareja falla)
 */
const fs = require('fs');
const path = require('path');

const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'styles', 'tokens.css'), 'utf8');
function block(selector) {
  const i = css.indexOf(selector);
  const body = css.slice(css.indexOf('{', i) + 1, css.indexOf('}', i));
  const out = {};
  for (const m of body.matchAll(/--([\w-]+):\s*(#[0-9A-Fa-f]{6})\s*;/g)) out[m[1]] = m[2];
  return out;
}
const light = block(':root');
const dark = { ...light, ...block("[data-theme='dark']") };

const lum = h => {
  const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

const PAIRS = [
  ['color-text', 'color-bg'], ['color-text', 'color-card'], ['color-text', 'color-primary-soft'],
  ['color-text-soft', 'color-bg'], ['color-text-soft', 'color-card'],
  ['color-primary-fg', 'color-primary'], ['color-primary', 'color-card'], ['color-primary', 'color-bg'], ['color-primary', 'color-primary-soft'],
  ['color-high-fg', 'color-high-bg'], ['color-amber-fg', 'color-amber-bg'], ['color-neutral-fg', 'color-neutral-bg'], ['color-verified-fg', 'color-verified-bg'],
  ['color-on-high', 'color-high'], ['color-on-amber', 'color-amber'], ['color-on-neutral', 'color-neutral'],
  ['color-on-hero', 'color-hero-from'], ['color-on-hero', 'color-hero-to'],
  ['color-primary-fg', 'color-brand-from'], ['color-primary-fg', 'color-brand-to'],
];

let fail = 0;
for (const [name, t] of [['claro', light], ['oscuro', dark]]) {
  for (const [fg, bg] of PAIRS) {
    if (!t[fg] || !t[bg]) { console.log(`${name.padEnd(6)} ${fg} / ${bg}: falta token`); fail++; continue; }
    const r = ratio(t[fg], t[bg]);
    const ok = r >= 4.5;
    if (!ok) fail++;
    console.log(`${name.padEnd(6)} ${(fg + ' / ' + bg).padEnd(42)} ${r.toFixed(2)} ${ok ? 'OK' : 'FALLA'}`);
  }
}
console.log(`fallas: ${fail}`);
process.exit(fail ? 1 : 0);
