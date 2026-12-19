/**
 * ViewerApi – the contract the Savora React sub-apps (QTO, Filter, IDS Creator,
 * AI) use to talk to the viewer. In 2.0 it is a thin adapter over That Open
 * components (FragmentsManager, Hider, Highlighter) instead of custom caches.
 */
import * as THREE from 'three';
import * as OBC from '@thatopen/components';
import * as FRAGS from '@thatopen/fragments';
import type { SavoraEngine } from './engine';
import type { ItemData, ItemsDataConfig, RgbaColor, ViewerApi } from './viewerTypes';
import { ITEM_DATA_WITH_PSETS, flattenItem, flattenPsets } from './itemData';

const toMap = (byModel: Record<string, number[] | Set<number>>): OBC.ModelIdMap => {
  const map: OBC.ModelIdMap = {};
  for (const [id, ids] of Object.entries(byModel)) map[id] = new Set(ids);
  return map;
};

export function createViewerApi(engine: SavoraEngine): ViewerApi {
  const { fragments, hider, highlighter, world } = engine;
  const colorStyles = new Set<string>();

  const guidsToMap = (guids: string[]) => fragments.guidsToModelIdMap(guids);

  const allLocalIds = async (model: FRAGS.FragmentsModel) => model.getItemsIdsWithGeometry();

  const api: ViewerApi = {
    async listGlobalIds() {
      const out: string[] = [];
      for (const model of fragments.list.values()) {
        const ids = await allLocalIds(model);
        const guids = await model.getGuidsByLocalIds(ids);
        for (const g of guids) if (g) out.push(g);
      }
      return out;
    },
    async getSelectedGlobalIds() {
      return fragments.modelIdMapToGuids(highlighter.selection.select ?? {});
    },
    async getVisibleGlobalIds() {
      const visible = await hider.getVisibilityMap(true);
      return fragments.modelIdMapToGuids(toMap(visible));
    },
    async getElementProps(globalId) {
      const map = await guidsToMap([globalId]);
      for (const [modelId, ids] of Object.entries(map)) {
        const model = fragments.list.get(modelId);
        if (!model || ids.size === 0) continue;
        const [data] = await model.getItemsData([...ids], ITEM_DATA_WITH_PSETS as Partial<FRAGS.ItemsDataConfig>);
        if (!data) continue;
        const flat = flattenItem(data as Record<string, unknown>);
        return { ifcClass: flat.ifcClass, psets: flat.psets, attributes: { ...flat.attributes, GlobalId: globalId } };
      }
      throw new Error(`Element with GlobalId ${globalId} is not available.`);
    },
    async getElementPropsFast(globalId) {
      return api.getElementProps(globalId);
    },
    async addToCache() {
      /* Fragments keeps its own item data cache – nothing to do. */
    },
    async selectGlobalIds(globalIds) {
      const map = await guidsToMap(globalIds);
      await highlighter.highlightByID('select', map, true, false);
    },
    async isolate(globalIds) {
      await hider.isolate(await guidsToMap(globalIds));
    },
    async ghost(globalIds) {
      const map = await guidsToMap(globalIds);
      for (const model of fragments.list.values()) {
        const keep = map[model.modelId] ? [...map[model.modelId]] : [];
        await model.setGhostItems(keep, true);
      }
      await fragments.core.update(true);
    },
    async color(globalIds, rgba: RgbaColor) {
      const map = await guidsToMap(globalIds);
      const color = new THREE.Color(rgba.r > 1 ? rgba.r / 255 : rgba.r, rgba.g > 1 ? rgba.g / 255 : rgba.g, rgba.b > 1 ? rgba.b / 255 : rgba.b);
      const name = `savora-${color.getHexString()}-${rgba.a}`;
      if (!highlighter.styles.has(name)) {
        highlighter.styles.set(name, { color, opacity: rgba.a ?? 1, transparent: (rgba.a ?? 1) < 1, renderedFaces: FRAGS.RenderedFaces.ONE });
      }
      colorStyles.add(name);
      await highlighter.highlightByID(name, map, false, false);
    },
    async clearColors() {
      for (const name of colorStyles) await highlighter.clear(name);
      for (const model of fragments.list.values()) model.clearGhost();
      await fragments.core.update(true);
    },
    async fitViewTo(globalIds) {
      const map = await guidsToMap(globalIds);
      if (OBC.ModelIdMapUtils.isEmpty(map)) return;
      await world.camera.fitToItems(map);
    },
    async clearIsolation() {
      await hider.set(true);
      for (const model of fragments.list.values()) model.clearGhost();
      await fragments.core.update(true);
    },
    async countElements() {
      let n = 0;
      for (const model of fragments.list.values()) n += (await allLocalIds(model)).length;
      return n;
    },
    async getItemsData(globalIds, config?: ItemsDataConfig) {
      const data = await fragments.getData(await guidsToMap(globalIds), config as Partial<FRAGS.ItemsDataConfig>);
      return Object.values(data).flat() as unknown as ItemData[];
    },
    async getItemsByCategory(categories: RegExp[]) {
      const result: Record<string, number[]> = {};
      for (const [modelId, model] of fragments.list) {
        const items = await model.getItemsOfCategories(categories);
        const ids = Object.values(items).flat();
        if (ids.length) result[modelId] = ids;
      }
      return result;
    },
    async getLoadedCategories() {
      const set = new Set<string>();
      for (const model of fragments.list.values()) {
        for (const c of await model.getItemsWithGeometryCategories()) if (c) set.add(c);
      }
      return [...set].sort();
    },
    async getItemsDataByModel(modelId, localIds, config) {
      const model = fragments.list.get(modelId);
      if (!model) return [];
      return (await model.getItemsData(localIds, config as Partial<FRAGS.ItemsDataConfig>)) as unknown as ItemData[];
    },
    iterElements(options) {
      const batchSize = Math.max(1, Math.floor(options?.batchSize ?? 500));
      return {
        async *[Symbol.asyncIterator]() {
          let batch: Array<{ modelId: string; localId: number; data: Record<string, unknown> }> = [];
          for (const [modelId, model] of fragments.list) {
            const ids = await allLocalIds(model);
            for (let i = 0; i < ids.length; i += batchSize) {
              const chunk = ids.slice(i, i + batchSize);
              const data = await model.getItemsData(chunk, ITEM_DATA_WITH_PSETS as Partial<FRAGS.ItemsDataConfig>);
              data.forEach((d, j) => d && batch.push({ modelId, localId: chunk[j], data: d as Record<string, unknown> }));
              if (batch.length >= batchSize) {
                yield batch;
                batch = [];
              }
            }
          }
          if (batch.length) yield batch;
        },
      };
    },
    async getModelSignature() {
      const modelFiles = [...fragments.list.keys()].map((id) => ({ id, name: id }));
      const elementCount = await api.countElements();
      return { signature: `${modelFiles.map((m) => m.id).join('|')}#${elementCount}`, elementCount, modelFiles };
    },
  };
  return api;
}

/** Collects every element as {GlobalId, ifcClass, properties} (used by the AI index). */
export async function collectElements(api: ViewerApi) {
  const out: Array<{ GlobalId: string; ifcClass: string; properties: Record<string, unknown> }> = [];
  for await (const batch of api.iterElements({ batchSize: 500 })) {
    for (const { data } of batch) {
      const flat = flattenItem(data);
      if (!flat.GlobalId) continue;
      out.push({ GlobalId: flat.GlobalId, ifcClass: flat.ifcClass, properties: { Name: flat.name, ...flattenPsets(flat.psets) } });
    }
  }
  return out;
}
