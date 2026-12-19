/**
 * Views sub-app (new in 2.0): 2D plan/elevation views from That Open `Views`
 * and saved camera viewpoints from `Viewpoints`.
 */
import * as OBC from '@thatopen/components';
import * as OBF from '@thatopen/components-front';
import * as BUI from '@thatopen/ui';
import * as BUIC from '@thatopen/ui-obc';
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
        <bim-button icon="solar:cursor-bold" @click=${() => views.open(Name)}><bim-tooltip><bim-label>Open</bim-label></bim-tooltip></bim-button>
        <bim-button icon="mdi:delete-outline" @click=${() => views.list.delete(Name)}><bim-tooltip><bim-label>Remove</bim-label></bim-tooltip></bim-button>`;
    },
  };
  for (const ev of [views.list.onItemSet, views.list.onItemDeleted, views.list.onItemUpdated]) ev.add(() => updateViews());
  views.list.onCleared.add(() => updateViews());

  // Cut fills + outlines in every 2D view (ClipStyler, style defined by the viewport app)
  const clipStyler = components.get(OBF.ClipStyler);
  views.list.onItemSet.add(({ value: view }) => {
    if (clipStyler.styles.has('Section')) clipStyler.createFromView(view, { items: { All: { style: 'Section' } } });
  });

  // ---- Viewpoints table ----
  // Stock ui-obc viewpoints table (go / delete actions built in)
  const [vpTable] = BUIC.tables.viewpointsList({ components }, true);

  const saveViewpoint = async () => {
    const vp = viewpoints.create();
    vp.world = world;
    vp.title = `Viewpoint ${viewpoints.list.size}`;
    await vp.updateCamera();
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
