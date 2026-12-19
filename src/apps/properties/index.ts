/**
 * Properties sub-app: That Open itemsData table for the current selection,
 * with search, expand, copy as TSV and CSV export.
 */
import * as OBC from '@thatopen/components';
import * as BUI from '@thatopen/ui';
import * as BUIC from '@thatopen/ui-obc';
import type * as FRAGS from '@thatopen/fragments';
import type { SavoraEngine } from '../../core/engine';
import { appBus } from '../../core/appBus';
import { ITEM_DATA_WITH_PSETS } from '../../core/itemData';

export function createPropertiesPanel(engine: SavoraEngine, onSelection?: (map: OBC.ModelIdMap) => void) {
  const { components, highlighter, fragments } = engine;

  const [table, updateTable] = BUIC.tables.itemsData({ components, modelIdMap: {} });
  table.preserveStructureOnFilter = true;
  table.indentationInText = false;

  let count = 0;
  const [summary, updateSummary] = BUI.Component.create<BUI.Label, { count: number }>(
    ({ count }) => BUI.html`<bim-label class="savora-muted">${count ? `${count} element(s) selected` : 'Select an element in the 3D view (Ctrl + click for multi-select)'}</bim-label>`,
    { count: 0 },
  );

  highlighter.events.select.onHighlight.add(async (modelIdMap) => {
    updateTable({ modelIdMap });
    count = Object.values(modelIdMap).reduce((n, ids) => n + ids.size, 0);
    updateSummary({ count });
    onSelection?.(modelIdMap);
    // Keep raw data of the first selected element for the IDS Creator
    const [modelId, ids] = Object.entries(modelIdMap)[0] ?? [];
    const model = modelId ? fragments.list.get(modelId) : undefined;
    if (model && ids?.size) {
      const [data] = await model.getItemsData([[...ids][0]], ITEM_DATA_WITH_PSETS as Partial<FRAGS.ItemsDataConfig>);
      appBus.selectedItemData = (data as Record<string, unknown>) ?? null;
      appBus.emit();
    }
  });
  highlighter.events.select.onClear.add(() => {
    updateTable({ modelIdMap: {} });
    updateSummary({ count: 0 });
    appBus.selectedItemData = null;
    appBus.emit();
  });

  return BUI.Component.create<BUI.Panel>(() => {
    const onSearch = (e: Event) => {
      const value = (e.target as BUI.TextInput).value;
      table.queryString = value !== '' ? value : null;
    };
    const onExpand = ({ target }: { target: BUI.Button }) => {
      table.expanded = !table.expanded;
      target.label = table.expanded ? 'Collapse' : 'Expand';
    };
    const copyTsv = () => navigator.clipboard.writeText(table.tsv);
    const exportCsv = () => table.downloadData('savora-properties', 'csv');
    return BUI.html`
      <bim-panel>
        <bim-panel-section label="Element data" icon="mdi:information-outline">
          ${summary}
          <div style="display:flex; gap:0.375rem; flex-wrap:wrap;">
            <bim-button label="Expand" icon="mdi:unfold-more-horizontal" @click=${onExpand}></bim-button>
            <bim-button label="Copy TSV" icon="mdi:content-copy" @click=${copyTsv}></bim-button>
            <bim-button label="Export CSV" icon="mdi:file-delimited-outline" @click=${exportCsv}></bim-button>
          </div>
          <bim-text-input @input=${onSearch} placeholder="Search property or value…" debounce="250"></bim-text-input>
          ${table}
        </bim-panel-section>
      </bim-panel>`;
  });
}
