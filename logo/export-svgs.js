// Writes every concept as standalone SVG files: node logo/export-svgs.js
// Output: logo/svg/<concept>-{color,dark,mono,small}.svg (default slider values).
const fs = require('fs');
const path = require('path');
const VM = require('./logos.js');

const out = path.join(__dirname, 'svg');
fs.mkdirSync(out, { recursive: true });

const variants = {
  color: {},
  dark: { onDark: true },
  mono: { mono: true },
  small: { small: true },
};
for (const name of ['layers', 'twist', 'weights', 'pour']) {
  for (const [v, opts] of Object.entries(variants)) {
    const file = path.join(out, `${name}-${v}.svg`);
    fs.writeFileSync(file, VM[name]({}, { uid: `${name}-${v}`, ...opts }) + '\n');
  }
}
console.log('Wrote SVGs to', out);
