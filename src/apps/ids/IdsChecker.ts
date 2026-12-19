/**
 * IDS Checker sub-app – built on That Open IDSSpecifications (validation),
 * the ui-obc IDS chart and a standard bim-table for results.
 * Replaces Savora 1.x's own validator, workers and caches.
 */
import * as THREE from 'three';
import * as OBC from '@thatopen/components';
import * as FRAGS from '@thatopen/fragments';
import * as BUI from '@thatopen/ui';
import * as BUIC from '@thatopen/ui-obc';
import { type SavoraEngine, downloadBlob, pickFiles } from '../../core/engine';
import { appBus } from '../../core/appBus';

type SpecRow = {
  Specification: string;
  Status: string;
  Applicable: number;
  Passed: number;
  Failed: number;
  Actions: string;
  id: string;
};

interface SpecResult {
  spec: OBC.IDSSpecification;
  result: OBC.IDSCheckResult;
  pass: boolean;
  applicable: number;
  passMap: OBC.ModelIdMap;
  failMap: OBC.ModelIdMap;
}

const style = (customId: string, color: string): FRAGS.MaterialDefinition & { customId: string } => ({
  customId,
  color: new THREE.Color(color),
  renderedFaces: FRAGS.RenderedFaces.ONE,
  opacity: 1,
  transparent: false,
});

const count = (map: OBC.ModelIdMap) => Object.values(map).reduce((n, s) => n + s.size, 0);

export function createIdsPanel(engine: SavoraEngine) {
  const { components, fragments, hider } = engine;
  const ids = components.get(OBC.IDSSpecifications);
  const results = new Map<string, SpecResult>();
  const sources: string[] = [];
  let running = false;

  const [chart, updateChart] = BUIC.charts.idsChart({ type: 'pie', addLabels: true, idsResult: [], components });
  chart.borderColor = '#00000000';
  chart.style.maxHeight = '14rem';

  const highlight = async (r: SpecResult | null) => {
    await fragments.resetHighlight();
    if (r) {
      await fragments.highlight(style('ids-pass', '#2e7d32'), r.passMap);
      await fragments.highlight(style('ids-fail', '#d32f2f'), r.failMap);
    }
    await fragments.core.update(true);
  };

  const [table, updateTable] = BUI.Component.create<BUI.Table<SpecRow>, object>((_state) => {
    const onCreated = (e?: Element) => {
      if (!e) return;
      const t = e as BUI.Table<SpecRow>;
      t.data = [...ids.list.values()].map((spec) => {
        const r = results.get(spec.identifier);
        return {
          data: {
            id: spec.identifier,
            Specification: spec.name,
            Status: r ? (r.pass ? '✅ Pass' : '❌ Fail') : '–',
            Applicable: r?.applicable ?? 0,
            Passed: r ? count(r.passMap) : 0,
            Failed: r ? count(r.failMap) : 0,
            Actions: '',
          },
        };
      });
    };
    return BUI.html`<bim-table ${BUI.ref(onCreated)}></bim-table>`;
  }, {});
  table.columns = [{ name: 'Specification', width: 'minmax(8rem, 1fr)' }, 'Status', 'Passed', 'Failed', { name: 'Actions', width: 'auto' }];
  table.hiddenColumns = ['id', 'Applicable'];
  table.dataTransform = {
    Actions: (_, row) => {
      const r = row.id ? results.get(row.id) : undefined;
      if (!r) return _;
      return BUI.html`
        <bim-button icon="mdi:palette" @click=${() => highlight(r)}><bim-tooltip><bim-label>Colour pass/fail</bim-label></bim-tooltip></bim-button>
        <bim-button icon="mdi:filter-variant" @click=${() => hider.isolate(r.failMap)}><bim-tooltip><bim-label>Isolate failing</bim-label></bim-tooltip></bim-button>
        <bim-button icon="solar:cursor-bold" @click=${() => engine.highlighter.highlightByID('select', r.failMap, true, true)}><bim-tooltip><bim-label>Select failing</bim-label></bim-tooltip></bim-button>`;
    },
  };

  const loadXml = (xml: string, name = 'IDS') => {
    const specs = ids.load(xml);
    sources.push(`${name} (${specs.length} specs)`);
    updateTable();
    updatePanel();
    return specs;
  };

  const run = async () => {
    if (running || fragments.list.size === 0) return;
    running = true;
    updatePanel();
    results.clear();
    try {
      for (const spec of ids.list.values()) {
        const { pass, applicable, result } = await spec.verify([/.*/]);
        const { pass: passMap, fail: failMap } = ids.getModelIdMap(result);
        results.set(spec.identifier, { spec, result, pass, applicable, passMap, failMap });
        updateTable();
      }
      updateChart({ idsResult: [...results.values()].map((r) => r.result) });
      const all = [...results.values()];
      await highlight(
        all.length
          ? { ...all[0], passMap: OBC.ModelIdMapUtils.join(all.map((r) => r.passMap)), failMap: OBC.ModelIdMapUtils.join(all.map((r) => r.failMap)) }
          : null,
      );
    } finally {
      running = false;
      updatePanel();
    }
  };

  const clear = async () => {
    ids.list.clear();
    results.clear();
    sources.length = 0;
    updateChart({ idsResult: [] });
    updateTable();
    updatePanel();
    await highlight(null);
  };

  const exportJson = async () => {
    const report: Record<string, unknown>[] = [];
    for (const r of results.values()) {
      const failed = await fragments.modelIdMapToGuids(r.failMap);
      const passed = await fragments.modelIdMapToGuids(r.passMap);
      report.push({ specification: r.spec.name, description: r.spec.description, pass: r.pass, applicable: r.applicable, passed, failed });
    }
    downloadBlob(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }), 'savora-ids-report.json');
  };

  const exportIds = () => {
    const xml = ids.export({ title: 'Savora IDS', author: 'Savora Viewer', date: new Date() });
    downloadBlob(new Blob([xml], { type: 'application/xml' }), 'savora.ids');
  };

  // The IDS Creator (React) can send a freshly built IDS straight to the checker
  appBus.validateIds = async (xml, name) => {
    await clear();
    loadXml(xml, name ?? 'IDS Creator');
    await run();
  };

  const onLoad = async () => {
    const files = await pickFiles('.ids,.xml');
    for (const f of files) {
      try {
        loadXml(await f.text(), f.name);
      } catch (error) {
        console.error(error);
        window.alert(`Could not read ${f.name}: ${(error as Error).message}`);
      }
    }
  };

  const [panel, updatePanel] = BUI.Component.create<BUI.Panel, object>((_state) => {
    const hasSpecs = ids.list.size > 0;
    return BUI.html`
      <bim-panel>
        <bim-panel-section label="IDS files" icon="mdi:file-check-outline">
          <div style="display:flex; gap:0.375rem; flex-wrap:wrap;">
            <bim-button label="Load IDS" icon="mdi:folder-open-outline" @click=${onLoad}></bim-button>
            <bim-button label="Run check" icon="mdi:play" ?disabled=${!hasSpecs || running} ?loading=${running} @click=${run}></bim-button>
            <bim-button label="Clear" icon="mdi:close" ?disabled=${!hasSpecs} @click=${clear}></bim-button>
          </div>
          <bim-label class="savora-muted">${sources.length ? sources.join(' · ') : 'Load one or more .ids files, or build one with the IDS Creator.'}</bim-label>
        </bim-panel-section>
        <bim-panel-section label="Specifications" icon="mdi:format-list-checks">
          ${table}
        </bim-panel-section>
        <bim-panel-section label="Summary" icon="mdi:chart-pie">
          ${chart}
          <div style="display:flex; gap:0.375rem; flex-wrap:wrap;">
            <bim-button label="Reset colours" icon="mdi:palette-outline" @click=${() => highlight(null)}></bim-button>
            <bim-button label="Report JSON" icon="mdi:code-json" ?disabled=${results.size === 0} @click=${exportJson}></bim-button>
            <bim-button label="Save IDS" icon="mdi:content-save-outline" ?disabled=${!hasSpecs} @click=${exportIds}></bim-button>
          </div>
        </bim-panel-section>
      </bim-panel>`;
  }, {});

  return panel;
}
