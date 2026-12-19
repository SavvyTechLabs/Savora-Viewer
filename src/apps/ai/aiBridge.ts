/**
 * Glue between the AI chat and the viewer: builds the model context sent to
 * the AI and executes the SELECTION commands it replies with.
 */
import * as OBC from '@thatopen/components';
import type { SavoraEngine } from '../../core/engine';
import type { ViewerApi } from '../../core/viewerTypes';
import { flattenItem, flattenPsets, describeElement, ITEM_DATA_WITH_PSETS } from '../../core/itemData';
import { AIQueryEngine } from './AIQueryEngine';
import type { SelectionCommand } from './ChatWindow';
import type * as FRAGS from '@thatopen/fragments';

export function createAiBridge(engine: SavoraEngine, viewerApi: ViewerApi) {
  const { fragments, highlighter, hider } = engine;
  const ai = AIQueryEngine.getInstance();
  ai.setViewerApi(viewerApi);
  engine.onModelsChanged.add(() => {
    if (fragments.list.size) void ai.indexModel(true);
  });

  const getModelDataForAI = async (question?: string) => {
    const lines: string[] = [];
    if (fragments.list.size === 0) return 'No models are currently loaded in the viewer.';
    try {
      lines.push(await ai.generateContext(question || ''), '---');
    } catch (e) {
      console.warn('AI engine not ready', e);
    }
    lines.push(`Loaded models (${fragments.list.size}): ${[...fragments.list.keys()].join(', ')}`);
    for (const [modelId, model] of fragments.list) {
      const cats = await model.getItemsWithGeometryCategories();
      const counts: string[] = [];
      for (const c of cats.filter(Boolean).slice(0, 25)) {
        const items = await model.getItemsOfCategories([new RegExp(`^${c}$`)]);
        counts.push(`${c}: ${Object.values(items).flat().length}`);
      }
      lines.push(`- ${modelId}: ${counts.join(' | ')}`);
    }
    const selection = highlighter.selection.select ?? {};
    const selected = Object.entries(selection).flatMap(([m, ids]) => [...ids].map((id) => [m, id] as const));
    if (selected.length) {
      lines.push(`Active selection count: ${selected.length}`);
      for (const [modelId, localId] of selected.slice(0, 5)) {
        const [data] = (await fragments.list.get(modelId)?.getItemsData([localId], ITEM_DATA_WITH_PSETS as Partial<FRAGS.ItemsDataConfig>)) ?? [];
        if (data) lines.push(describeElement({ ...flattenItem(data as Record<string, unknown>), modelId }));
      }
    }
    return lines.join('\n');
  };

  let seq = 0;
  const onRequestSelection = async (command: SelectionCommand) => {
    const requestId = ++seq;
    if (command.action === 'clear') {
      await highlighter.clear('select');
      await hider.set(true);
      return;
    }
    const terms = Object.entries(command.filter ?? {}).flatMap(([key, raw]) =>
      (Array.isArray(raw) ? raw : [raw]).filter((v) => v != null).map((v) => ({ key: key.toLowerCase(), value: String(v).toLowerCase() })),
    );
    if (!terms.length) return;
    const match: OBC.ModelIdMap = {};
    for await (const batch of viewerApi.iterElements({ batchSize: 400 })) {
      if (requestId !== seq) return;
      for (const { modelId, localId, data } of batch) {
        const el = flattenItem(data);
        const entries = Object.entries({ ...el.attributes, category: el.ifcClass, ifcclass: el.ifcClass, globalid: el.GlobalId, ...flattenPsets(el.psets) }).map(
          ([k, v]) => [k.toLowerCase(), String(v ?? '').toLowerCase()] as const,
        );
        const ok = terms.every(({ key, value }) =>
          ['text', 'query', 'keyword', 'search'].includes(key)
            ? entries.some(([, v]) => v.includes(value))
            : entries.some(([k, v]) => (k.includes(key) || key.includes(k.split('.').pop() ?? k)) && v.includes(value)),
        );
        if (ok) OBC.ModelIdMapUtils.append(match, modelId, localId);
      }
    }
    if (OBC.ModelIdMapUtils.isEmpty(match)) return;
    await hider.set(true);
    if (command.mode === 'isolate' || command.mode === 'focus') await hider.isolate(match);
    await highlighter.highlightByID('select', match, true, command.mode === 'focus');
  };

  return { getModelDataForAI, onRequestSelection };
}
