/**
 * Small helpers that turn That Open `ItemData` into flat, Savora friendly shapes
 * (used by the AI, QTO and filter sub-apps through the ViewerApi).
 */
import type { ItemsDataConfig } from './viewerTypes';

/** Item data config that includes property & quantity sets. */
export const ITEM_DATA_WITH_PSETS: ItemsDataConfig = {
  attributesDefault: true,
  relations: {
    IsDefinedBy: { attributes: true, relations: true },
    IsTypedBy: { attributes: true, relations: false },
  },
};

type Attr = { value?: unknown } | undefined;
const val = (a: unknown): unknown => (a && typeof a === 'object' && 'value' in (a as object) ? (a as { value: unknown }).value : a);

const QUANTITY_KEYS = ['NominalValue', 'LengthValue', 'AreaValue', 'VolumeValue', 'CountValue', 'WeightValue', 'TimeValue'];

export interface FlatElement {
  modelId?: string;
  localId?: number;
  GlobalId: string;
  ifcClass: string;
  name?: string;
  attributes: Record<string, unknown>;
  psets: Record<string, Record<string, unknown>>;
}

/** Flattens a fragments ItemData record into attributes + psets. */
export function flattenItem(data: Record<string, unknown>): FlatElement {
  const attributes: Record<string, unknown> = {};
  for (const [key, raw] of Object.entries(data)) {
    if (Array.isArray(raw)) continue;
    const v = val(raw);
    if (v === undefined || v === null || typeof v === 'object') continue;
    attributes[key.startsWith('_') ? key.slice(1) : key] = v;
  }
  const psets: Record<string, Record<string, unknown>> = {};
  const defs = (data.IsDefinedBy as Record<string, unknown>[] | undefined) ?? [];
  for (const def of defs) {
    const psetName = String(val(def.Name as Attr) ?? '');
    if (!psetName) continue;
    const props = (def.HasProperties ?? def.Quantities) as Record<string, unknown>[] | undefined;
    if (!Array.isArray(props)) continue;
    const target = (psets[psetName] ??= {});
    for (const prop of props) {
      const propName = String(val(prop.Name as Attr) ?? '');
      if (!propName) continue;
      const key = QUANTITY_KEYS.find((k) => k in prop);
      target[propName] = key ? val(prop[key]) : null;
    }
  }
  const ifcClass = String(val(data._category as Attr) ?? attributes.category ?? 'Unknown').toUpperCase();
  return {
    localId: Number(val(data._localId as Attr)),
    GlobalId: String(val(data._guid as Attr) ?? val(data.GlobalId as Attr) ?? ''),
    ifcClass,
    name: attributes.Name as string | undefined,
    attributes,
    psets,
  };
}

/** `Pset.Prop -> value` map, used by IDS-like matching and AI indexing. */
export function flattenPsets(psets: Record<string, Record<string, unknown>>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [pset, props] of Object.entries(psets)) {
    for (const [prop, v] of Object.entries(props)) out[`${pset}.${prop}`] = v;
  }
  return out;
}

/** Compact text dump for AI prompts. */
export function describeElement(el: FlatElement, maxProps = 120): string {
  const lines = [`${el.ifcClass} "${el.name ?? ''}" GlobalId=${el.GlobalId}`];
  const flat = flattenPsets(el.psets);
  const entries = Object.entries(flat);
  for (const [k, v] of entries.slice(0, maxProps)) lines.push(`  - ${k}: ${String(v)}`);
  if (entries.length > maxProps) lines.push(`  (${entries.length - maxProps} more properties)`);
  return lines.join('\n');
}
