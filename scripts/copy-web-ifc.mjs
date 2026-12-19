// Copies the web-ifc WASM runtime that matches the installed web-ifc version
// into public/web-ifc so IfcLoader never loads a mismatching build.
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules', 'web-ifc');
const dest = join(root, 'public', 'web-ifc');
if (!existsSync(src)) process.exit(0);
mkdirSync(dest, { recursive: true });
for (const file of ['web-ifc.wasm', 'web-ifc-mt.wasm']) {
  if (existsSync(join(src, file))) copyFileSync(join(src, file), join(dest, file));
}
console.log('[savora] web-ifc wasm copied to public/web-ifc');
