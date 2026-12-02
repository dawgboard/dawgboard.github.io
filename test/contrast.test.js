/* Checks that text stays readable in both themes, whatever eLC page is behind the frosted backdrop.
   Reads the colours straight out of ui.js, so a colour tweak that makes text too faint fails here.
   Targets are WCAG AA: 4.5 to 1 for normal text, 3 to 1 for large bold text. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const ui = fs.readFileSync(path.join(__dirname, '..', 'src', 'ui.js'), 'utf8');
const css = ui.slice(ui.indexOf('const CSS = `'), ui.indexOf('`;', ui.indexOf('const CSS = `')));
const darkAt = css.indexOf('prefers-color-scheme: dark');
const themes = { light: css.slice(0, darkAt), dark: css.slice(darkAt, css.indexOf('@keyframes')) };

const parse = (text) => {
  const hex = text.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    const s = hex[1].length === 3 ? hex[1].replace(/./g, '$&$&') : hex[1];
    return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16)).concat(1);
  }
  const m = text.match(/^rgba?\(([^)]+)\)$/);
  const n = m[1].split(',').map(Number);
  return [n[0], n[1], n[2], n.length > 3 ? n[3] : 1];
};
const vars = (block) => {
  const out = {};
  block.replace(/--([a-z0-9]+):\s*([^;]+);/g, (_, k, v) => { out[k] = parse(v.trim()); });
  return out;
};
const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
const lum = (c) => {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
};
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

/* The backdrop is see-through, so check against both extremes of what can sit behind it. */
const PAGES = [[255, 255, 255, 1], [0, 0, 0, 1]];
const WHITE = [255, 255, 255, 1];

for (const name of ['light', 'dark']) {
  test(name + ' theme: every text colour is readable on its background', () => {
    const v = vars(themes[name]);
    const low = [];
    const need = (label, fg, bg, min) => { const r = ratio(fg, bg); if (r < min) low.push(label + ' ' + r.toFixed(2) + ' (needs ' + min + ')'); };
    PAGES.forEach((page, i) => {
      const behind = i ? 'a black page' : 'a white page';
      const sheet = over(v.bg, page);
      const card = over(v.card, sheet);
      need('text on card over ' + behind, v.text, card, 4.5);
      need('grey text on card over ' + behind, v.sub, card, 4.5);
      need('grey text on backdrop over ' + behind, v.sub, sheet, 4.5);
      need('red text on card over ' + behind, v.red, card, 4.5);
      need('red heading on backdrop over ' + behind, v.alert, sheet, 4.5);
      need('green text on card over ' + behind, v.green, card, 4.5);
      for (let n = 1; n <= 6; n++) need('course colour ' + n + ' on card over ' + behind, v['c' + n], card, 3);
    });
    need('white on a red button or pill', WHITE, v.solid, 4.5);
    assert.deepStrictEqual(low, []);
  });
}

test('no text is smaller than 12px', () => {
  const small = (css.match(/font(?:-size)?:\s*(\d+)px/g) || []).map((s) => parseInt(s.match(/(\d+)px/)[1], 10)).filter((n) => n < 12);
  assert.deepStrictEqual(small, []);
});
