/** Registers the bundled icon subset (see scripts/build-icons.mjs) so no Iconify API calls are needed. */
import { addCollection } from 'iconify-icon';
import type { IconifyJSON } from 'iconify-icon';
import collections from './icons.json';

export function registerIcons() {
  for (const collection of collections as unknown as IconifyJSON[]) addCollection(collection);
}
