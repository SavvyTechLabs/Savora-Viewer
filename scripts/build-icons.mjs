/**
 * Bundles every icon Savora (and the That Open UI it uses) references into
 * src/shell/icons.json, so icons render offline and without the Iconify API.
 * Run `npm run icons` after adding new icon names.
 */
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { getIcons } from '@iconify/utils';

const root = new URL('..', import.meta.url).pathname;
const sources = [
  join(root, 'node_modules/@thatopen/ui/dist/index.js'),
  join(root, 'node_modules/@thatopen/ui-obc/dist/index.js'),
];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(ts|tsx)$/.test(name)) sources.push(p);
  }
};
walk(join(root, 'src'));

const re = /['"`]([a-z0-9-]+):([a-z0-9-]+)['"`]/g;
const wanted = new Map();
for (const file of sources) {
  for (const [, prefix, name] of readFileSync(file, 'utf8').matchAll(re)) {
    if (!wanted.has(prefix)) wanted.set(prefix, new Set());
    wanted.get(prefix).add(name);
  }
}

const collections = [];
for (const [prefix, names] of wanted) {
  let set;
  try {
    set = JSON.parse(readFileSync(join(root, `node_modules/@iconify-json/${prefix}/icons.json`), 'utf8'));
  } catch {
    continue; // not an icon prefix (or collection not installed)
  }
  const subset = getIcons(set, [...names]);
  if (subset && Object.keys(subset.icons).length) collections.push(subset);
}
writeFileSync(join(root, 'src/shell/icons.json'), JSON.stringify(collections));
console.log(collections.map((c) => `${c.prefix}: ${Object.keys(c.icons).length}`).join(', '));
