/**
 * Viewport sub-app: the floating That Open toolbar (camera, visibility,
 * clipping, measurements, render style) and the view cube.
 * Each tool is the stock That Open component; we only wire buttons to it.
 */
import * as THREE from 'three';
import * as OBC from '@thatopen/components';
import * as OBF from '@thatopen/components-front';
import * as FRAGS from '@thatopen/fragments';
import * as BUI from '@thatopen/ui';
import * as BUIC from '@thatopen/ui-obc';
import { type SavoraEngine, fitAll } from '../../core/engine';

type Tool = 'select' | 'clip' | 'length' | 'area' | 'volume' | 'angle';

const HINTS: Record<Tool, string> = {
  select: '',
  clip: 'Double-click a surface to add a section plane · Delete removes the plane under the cursor',
  length: 'Double-click to start and end a dimension · Delete removes the one under the cursor',
  area: 'Double-click to add points · Enter to close the area · Delete removes',
  volume: 'Double-click an element to measure its volume · Enter to finish',
  angle: 'Double-click three points to measure an angle · Delete removes',
};

export function setupViewport(engine: SavoraEngine) {
  const { components, world, viewport, fragments, hider, highlighter } = engine;

  // ----- View cube (ui-obc) -----
  const viewCube = document.createElement('bim-view-cube') as BUIC.ViewCube;
  viewCube.camera = world.camera.three;
  viewport.append(viewCube);
  world.camera.controls.addEventListener('update', () => viewCube.updateOrientation());
  world.onCameraChanged.add((camera) => (viewCube.camera = camera.three));

  // ----- Tools -----
  const clipper = components.get(OBC.Clipper);
  clipper.enabled = false;
  clipper.config.color = new THREE.Color('#1976d2');

  const snap = [FRAGS.SnappingClass.POINT, FRAGS.SnappingClass.LINE];
  const length = components.get(OBF.LengthMeasurement);
  const area = components.get(OBF.AreaMeasurement);
  const volume = components.get(OBF.VolumeMeasurement);
  const angle = components.get(OBF.AngleMeasurement);
  for (const m of [length, area, volume, angle]) {
    m.world = world;
    m.color = new THREE.Color('#f07d1a');
    m.enabled = false;
  }
  length.snappings = snap;
  area.snappings = [FRAGS.SnappingClass.POINT];
  angle.snappings = snap;

  const measurers = { length, area, volume, angle } as const;
  let tool: Tool = 'select';

  const hint = document.createElement('div');
  hint.className = 'savora-hint';
  viewport.append(hint);

  const setTool = (next: Tool) => {
    tool = tool === next ? 'select' : next;
    clipper.enabled = tool === 'clip';
    for (const [name, m] of Object.entries(measurers)) m.enabled = tool === name;
    highlighter.enabled = tool === 'select';
    hint.textContent = HINTS[tool];
    hint.classList.toggle('visible', tool !== 'select');
    updateToolbar();
  };

  viewport.addEventListener('dblclick', () => {
    if (tool === 'clip') clipper.create(world);
    else if (tool !== 'select') measurers[tool].create();
  });
  window.addEventListener('keydown', (e) => {
    if ((e.target as HTMLElement)?.closest?.('input, textarea, bim-text-input')) return;
    if (e.code === 'Escape') return setTool('select');
    if (e.code === 'Enter' || e.code === 'NumpadEnter') {
      if (tool === 'area') area.endCreation();
      if (tool === 'volume') volume.endCreation();
    }
    if (e.code === 'Delete' || e.code === 'Backspace') {
      if (tool === 'clip') clipper.delete(world);
      else if (tool !== 'select') measurers[tool].delete();
    }
  });

  // ----- Visibility helpers -----
  const selection = () => highlighter.selection.select ?? {};
  const hasSelection = () => !OBC.ModelIdMapUtils.isEmpty(selection());
  let ghosted = false;
  const ghost = async () => {
    ghosted = !ghosted;
    const sel = selection();
    for (const model of fragments.list.values()) {
      if (ghosted) await model.setGhostItems(sel[model.modelId] ? [...sel[model.modelId]] : [], true);
      else model.clearGhost();
    }
    await fragments.core.update(true);
    updateToolbar();
  };
  const showAll = async () => {
    await hider.set(true);
    if (ghosted) await ghost();
  };

  // ----- Camera -----
  let projection: OBC.CameraProjection = 'Perspective';
  let navMode: OBC.NavModeID = 'Orbit';
  const toggleProjection = async () => {
    projection = projection === 'Perspective' ? 'Orthographic' : 'Perspective';
    await world.camera.projection.set(projection);
    world.renderer!.postproduction.updateCamera();
    updateToolbar();
  };
  const setNav = (mode: OBC.NavModeID) => {
    navMode = mode;
    world.camera.set(mode);
    updateToolbar();
  };

  // ----- Render style -----
  const styles: Array<[string, OBF.PostproductionAspect]> = [
    ['Color + pen + shadows', OBF.PostproductionAspect.COLOR_PEN_SHADOWS],
    ['Color + pen', OBF.PostproductionAspect.COLOR_PEN],
    ['Color + shadows', OBF.PostproductionAspect.COLOR_SHADOWS],
    ['Color', OBF.PostproductionAspect.COLOR],
    ['Pen (drawing)', OBF.PostproductionAspect.PEN],
    ['Pen + shadows', OBF.PostproductionAspect.PEN_SHADOWS],
  ];

  const clearMeasurements = () => {
    for (const m of Object.values(measurers)) m.list.clear();
  };

  const [toolbar, updateToolbar] = BUI.Component.create<BUI.Toolbar, object>((_state) => {
    const btn = (label: string, icon: string, onClick: () => unknown, active = false, disabled = false) =>
      BUI.html`<bim-button vertical label=${label} icon=${icon} ?active=${active} ?disabled=${disabled} @click=${onClick}></bim-button>`;
    return BUI.html`
      <bim-toolbar class="savora-toolbar">
        <bim-toolbar-section label="Camera" icon="tabler:camera">
          ${btn('Fit', 'mdi:fit-to-screen-outline', () => fitAll(engine))}
          ${btn(projection === 'Perspective' ? 'Perspective' : 'Ortho', 'tabler:perspective', toggleProjection, projection === 'Orthographic')}
          ${btn('Orbit', 'tabler:rotate-3d', () => setNav('Orbit'), navMode === 'Orbit')}
          ${btn('Walk', 'tabler:walk', () => setNav('FirstPerson'), navMode === 'FirstPerson', projection === 'Orthographic')}
          ${btn('Plan', 'tabler:map', () => setNav('Plan'), navMode === 'Plan')}
        </bim-toolbar-section>
        <bim-toolbar-section label="Visibility" icon="tabler:eye">
          ${btn('Isolate', 'mdi:filter-variant', async () => hasSelection() && hider.isolate(selection()))}
          ${btn('Hide', 'mdi:eye-off-outline', async () => hasSelection() && hider.set(false, selection()))}
          ${btn('X-ray', 'mdi:ghost-outline', ghost, ghosted)}
          ${btn('Show all', 'mdi:eye-outline', showAll)}
          ${btn('Clear', 'mdi:selection-off', () => highlighter.clear('select'))}
        </bim-toolbar-section>
        <bim-toolbar-section label="Section" icon="tabler:cut">
          ${btn('Clip', 'mdi:box-cutter', () => setTool('clip'), tool === 'clip')}
          ${btn('Remove', 'mdi:delete-sweep-outline', () => clipper.deleteAll())}
        </bim-toolbar-section>
        <bim-toolbar-section label="Measure" icon="tabler:ruler-measure">
          ${btn('Length', 'tabler:ruler-2', () => setTool('length'), tool === 'length')}
          ${btn('Area', 'tabler:square-dashed', () => setTool('area'), tool === 'area')}
          ${btn('Volume', 'tabler:box', () => setTool('volume'), tool === 'volume')}
          ${btn('Angle', 'tabler:angle', () => setTool('angle'), tool === 'angle')}
          ${btn('Clear', 'mdi:delete-sweep-outline', clearMeasurements)}
        </bim-toolbar-section>
        <bim-toolbar-section label="Display" icon="tabler:palette">
          <bim-dropdown required style="min-width: 11rem" @change=${({ target }: { target: BUI.Dropdown }) => {
            world.renderer!.postproduction.style = Number(target.value[0]) as OBF.PostproductionAspect;
          }}>
            ${styles.map(([label, value]) => BUI.html`<bim-option label=${label} value=${value} ?checked=${world.renderer!.postproduction.style === value}></bim-option>`)}
          </bim-dropdown>
          ${btn('Grid', 'mdi:grid', () => {
            engine.grid.visible = !engine.grid.visible;
            updateToolbar();
          }, engine.grid.visible)}
        </bim-toolbar-section>
      </bim-toolbar>`;
  }, {});

  viewport.append(toolbar);
  return { setTool };
}
