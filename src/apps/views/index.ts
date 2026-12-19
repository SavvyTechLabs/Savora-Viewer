/**
 * Views sub-app (new in 2.0): 2D plan/elevation views from That Open `Views`
 * and saved camera viewpoints from `Viewpoints`.
 */
import * as OBC from '@thatopen/components';
import * as BUI from '@thatopen/ui';
import type { SavoraEngine } from '../../core/engine';

type Row = { Name: string; Actions: string };

export function createViewsPanel(engine: SavoraEngine) {
  const { components, world } = engine;
  const views = components.get(OBC.Views);
  const viewpoints = components.get(OBC.Viewpoints);
  OBC.Views.defaultRange = 100;

  // ---- 2D views table (from the official Views example) ----
  const [viewsTable, updateViews] = BUI.Component.create<BUI.Table<Row>, object>((_state) => {
    const onCreated = (e?: Element) => {
      if (!e) return;
      (e as BUI.Table<Row>).data = [...views.list.keys()].map((Name) => ({ data: { Name, Actions: '' } }));
    };
    return BUI.html`<bim-table ${BUI.ref(onCreated)}></bim-table>`;
  }, {});
  viewsTable.headersHidden = true;
  viewsTable.noIndentation = true;
  viewsTable.columns = ['Name', { name: 'Actions', width: 'auto' }];
  viewsTable.dataTransform = {
    Actions: (_, { Name }) => {
      if (!Name || !views.list.get(Name)) return _;
      return BUI.html`
        <bim-button tooltip-title="Open" icon="solar:cursor-bold" @click=${() => views.open(Name)}></bim-button>
        <bim-button tooltip-title="Remove" icon="mdi:delete-outline" @click=${() => views.list.delete(Name)}></bim-button>`;
    },
  };
  for (const ev of [views.list.onItemSet, views.list.onItemDeleted, views.list.onItemUpdated]) ev.add(() => updateViews());
  views.list.onCleared.add(() => updateViews());

  // ---- Viewpoints table ----
  const [vpTable, updateVps] = BUI.Component.create<BUI.Table<Row & { Guid: string }>, object>((_state) => {
    const onCreated = (e?: Element) => {
      if (!e) return;
      (e as BUI.Table<Row & { Guid: string }>).data = [...viewpoints.list.values()].map((vp) => ({
        data: { Name: vp.title || 'Viewpoint', Guid: vp.guid, Actions: '' },
      }));
    };
    return BUI.html`<bim-table ${BUI.ref(onCreated)}></bim-table>`;
  }, {});
  vpTable.headersHidden = true;
  vpTable.noIndentation = true;
  vpTable.hiddenColumns = ['Guid'];
  vpTable.columns = ['Name', { name: 'Actions', width: 'auto' }];
  vpTable.dataTransform = {
    Actions: (_, { Guid }) => {
      const vp = Guid ? viewpoints.list.get(Guid) : undefined;
      if (!vp) return _;
      return BUI.html`
        <bim-button tooltip-title="Go" icon="tabler:camera" @click=${() => vp.go()}></bim-button>
        <bim-button tooltip-title="Remove" icon="mdi:delete-outline" @click=${() => viewpoints.list.delete(vp.guid)}></bim-button>`;
    },
  };
  for (const ev of [viewpoints.list.onItemSet, viewpoints.list.onItemDeleted, viewpoints.list.onItemUpdated]) ev.add(() => updateVps());

  const saveViewpoint = async () => {
    const vp = viewpoints.create();
    vp.world = world;
    vp.title = `Viewpoint ${viewpoints.list.size}`;
    await vp.updateCamera();
    updateVps();
  };

  const fromStoreys = async ({ target }: { target: BUI.Button }) => {
    if (engine.fragments.list.size === 0) return;
    target.loading = true;
    try {
      await views.createFromIfcStoreys({ modelIds: [/.*/] });
    } finally {
      target.loading = false;
    }
  };

  return BUI.Component.create<BUI.Panel>(() => BUI.html`
    <bim-panel>
      <bim-panel-section label="2D views" icon="tabler:layout-2">
        <div style="display:flex; gap:0.375rem; flex-wrap:wrap;">
          <bim-button label="Plans from storeys" icon="tabler:stairs" @click=${fromStoreys}></bim-button>
          <bim-button label="Elevations" icon="tabler:building" @click=${() => views.createElevations({ combine: true })}></bim-button>
          <bim-button label="Close 2D view" icon="mdi:close" @click=${() => views.close()}></bim-button>
        </div>
        ${viewsTable}
      </bim-panel-section>
      <bim-panel-section label="Viewpoints" icon="tabler:camera">
        <bim-button label="Save current view" icon="mdi:camera-plus-outline" @click=${saveViewpoint}></bim-button>
        ${vpTable}
      </bim-panel-section>
    </bim-panel>`);
}
