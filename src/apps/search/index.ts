/**
 * Search sub-app (new in 2.0): saved queries and model statistics.
 *  - ItemsFinder: named queries by category / attribute (create, run, import, export)
 *  - ui-obc categoriesChart for the whole model or a query result
 *  - ui-obc attributesChart for "value distribution of attribute X in category Y"
 * Composed from the official ItemsFinder and Charts examples.
 */
import * as OBC from '@thatopen/components';
import * as BUI from '@thatopen/ui';
import * as BUIC from '@thatopen/ui-obc';
import { type SavoraEngine, downloadBlob, pickFiles } from '../../core/engine';

type Row = { Name: string; Actions: string };

const toRegex = (text: string) => {
  const t = text.trim();
  if (!t) return undefined;
  try {
    return new RegExp(t, 'i');
  } catch {
    return new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  }
};

export function createSearchPanel(engine: SavoraEngine) {
  const { components, fragments, hider, highlighter } = engine;
  const finder = components.get(OBC.ItemsFinder);

  // ---- Charts ----
  const [categoriesChart, updateCategories] = BUIC.charts.categoriesChart({
    type: 'pie',
    addLabels: false,
    modelIdMap: {},
    components,
  });
  categoriesChart.borderColor = '#00000000';
  const [categoriesLegend] = BUIC.charts.labels({ charts: [categoriesChart] });

  const [attributesChart, updateAttributes] = BUIC.charts.attributesChart({
    type: 'bar',
    addLabels: false,
    attribute: /empty/,
    category: /empty/,
    modelId: '',
    components,
  });
  attributesChart.borderColor = '#00000000';

  const allGeometry = async () => {
    const map: OBC.ModelIdMap = {};
    for (const [modelId, model] of fragments.list) {
      map[modelId] = new Set(await model.getItemsIdsWithGeometry());
    }
    return map;
  };
  const chartAll = async () => updateCategories({ modelIdMap: await allGeometry() });
  // Models finish streaming shortly after they are added
  engine.onModelsChanged.add(() => setTimeout(() => void chartAll(), 1500));

  // ---- Queries table ----
  const run = async (name: string) => {
    const query = finder.list.get(name);
    return query ? query.test() : {};
  };
  const [table, updateTable] = BUI.Component.create<BUI.Table<Row>, object>((_s) => {
    const onCreated = (e?: Element) => {
      if (!e) return;
      (e as BUI.Table<Row>).data = [...finder.list.keys()].map((Name) => ({ data: { Name, Actions: '' } }));
    };
    return BUI.html`<bim-table ${BUI.ref(onCreated)}></bim-table>`;
  }, {});
  table.headersHidden = true;
  table.noIndentation = true;
  table.columns = ['Name', { name: 'Actions', width: 'auto' }];
  table.style.maxHeight = '20rem';
  table.dataTransform = {
    Actions: (_, { Name }) => {
      if (!Name) return _;
      const act = (fn: (map: OBC.ModelIdMap) => unknown) => async ({ target }: { target: BUI.Button }) => {
        target.loading = true;
        try {
          await fn(await run(Name));
        } finally {
          target.loading = false;
        }
      };
      return BUI.html`
        <bim-button icon="mdi:filter-variant" @click=${act((m) => hider.isolate(m))}><bim-tooltip><bim-label>Isolate</bim-label></bim-tooltip></bim-button>
        <bim-button icon="solar:cursor-bold" @click=${act((m) => highlighter.highlightByID('select', m, true, true))}><bim-tooltip><bim-label>Select</bim-label></bim-tooltip></bim-button>
        <bim-button icon="mdi:chart-pie" @click=${act((m) => updateCategories({ modelIdMap: m }))}><bim-tooltip><bim-label>Chart</bim-label></bim-tooltip></bim-button>
        <bim-button icon="mdi:delete-outline" @click=${() => finder.list.delete(Name)}><bim-tooltip><bim-label>Delete</bim-label></bim-tooltip></bim-button>`;
    },
  };
  for (const ev of [finder.list.onItemSet, finder.list.onItemDeleted, finder.list.onItemUpdated]) ev.add(() => updateTable());

  // ---- Query builder ----
  const form = { name: '', category: '', attribute: '', value: '' };
  const addQuery = () => {
    const categories = toRegex(form.category);
    const name = toRegex(form.attribute);
    const value = toRegex(form.value);
    if (!categories && !name) return;
    const params: Parameters<typeof finder.create>[1][number] = {};
    if (categories) params.categories = [categories];
    if (name) params.attributes = { queries: [{ name, ...(value ? { value } : {}) }] };
    finder.create(form.name.trim() || `Query ${finder.list.size + 1}`, [params]);
  };
  const fromCategories = async ({ target }: { target: BUI.Button }) => {
    target.loading = true;
    try {
      await finder.addFromCategories();
    } finally {
      target.loading = false;
    }
  };
  const exportQueries = () =>
    downloadBlob(new Blob([JSON.stringify(finder.export(), null, 2)], { type: 'application/json' }), 'savora-queries.json');
  const importQueries = async () => {
    const [file] = await pickFiles('.json', false);
    if (!file) return;
    finder.import(JSON.parse(await file.text()));
  };

  // ---- Attribute distribution ----
  const attr = { category: 'WALL', attribute: 'ObjectType' };
  const chartAttribute = () => {
    const modelId = [...fragments.list.keys()][0];
    const category = toRegex(attr.category);
    const attribute = toRegex(attr.attribute);
    if (!modelId || !category || !attribute) return;
    updateAttributes({ modelId, category, attribute });
  };

  const field = (obj: Record<string, string>, key: string, label: string, placeholder = '') =>
    BUI.html`<bim-text-input label=${label} placeholder=${placeholder} value=${obj[key]}
      @input=${(e: Event) => (obj[key] = (e.target as BUI.TextInput).value)}></bim-text-input>`;

  return BUI.Component.create<BUI.Panel>(() => BUI.html`
    <bim-panel>
      <bim-panel-section label="Saved queries" icon="mdi:magnify">
        <div style="display:flex; gap:0.375rem; flex-wrap:wrap;">
          <bim-button label="One per category" icon="mdi:shape-outline" @click=${fromCategories}></bim-button>
          <bim-button label="Import" icon="mdi:folder-open-outline" @click=${importQueries}></bim-button>
          <bim-button label="Export" icon="mdi:download" @click=${exportQueries}></bim-button>
        </div>
        ${table}
      </bim-panel-section>
      <bim-panel-section label="New query" icon="mdi:plus" collapsed>
        ${field(form, 'name', 'Name', 'e.g. External walls')}
        ${field(form, 'category', 'IFC class (regex)', 'e.g. WALL|SLAB')}
        ${field(form, 'attribute', 'Attribute name (regex)', 'e.g. Name')}
        ${field(form, 'value', 'Attribute value (regex)', 'e.g. External')}
        <bim-button label="Add query" icon="mdi:check" @click=${addQuery}></bim-button>
      </bim-panel-section>
      <bim-panel-section label="Categories" icon="mdi:chart-pie">
        <bim-button label="Whole model" icon="mdi:refresh" @click=${chartAll}></bim-button>
        <div style="height: 16rem">${categoriesChart}</div>
        ${categoriesLegend}
      </bim-panel-section>
      <bim-panel-section label="Attribute distribution" icon="mdi:chart-bar" collapsed>
        ${field(attr, 'category', 'IFC class (regex)')}
        ${field(attr, 'attribute', 'Attribute (regex)')}
        <bim-button label="Show chart (first model)" icon="mdi:chart-bar" @click=${chartAttribute}></bim-button>
        <div style="height: 16rem">${attributesChart}</div>
      </bim-panel-section>
    </bim-panel>`);
}
