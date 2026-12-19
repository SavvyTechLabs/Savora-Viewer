/**
 * Viewport sub-app: the floating That Open toolbar (camera, visibility,
 * clipping, measurements, render style) and the view cube.
 * Each tool is the stock That Open component; we only wire buttons to it.
 */
import * as THREE from 'three';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import * as OBC from '@thatopen/components';
import * as OBF from '@thatopen/components-front';
import * as FRAGS from '@thatopen/fragments';
import * as BUI from '@thatopen/ui';
import * as BUIC from '@thatopen/ui-obc';
import { type SavoraEngine, fitAll } from '../../core/engine';

type Tool = 'select' | 'clip' | 'pin' | 'length' | 'area' | 'volume' | 'angle';

const HINTS: Record<Tool, string> = {
  select: '',
  clip: 'Double-click a surface to add a section plane · Delete removes the plane under the cursor',
  pin: 'Double-click a surface to drop a note pin · click a pin to remove it',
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
  clipper.config.color = new THREE.Color('#ef6b16');

  // Section fills + outlines on every clipping plane (ClipStyler)
  const clipStyler = components.get(OBF.ClipStyler);
  clipStyler.world = world;
  clipStyler.styles.set('Section', {
    linesMaterial: new LineMaterial({ color: '#0b2a3c', linewidth: 2 }),
    fillsMaterial: new THREE.MeshBasicMaterial({ color: '#cfd8e3', side: THREE.DoubleSide }),
  });
  let sectionFills = true;
  clipper.list.onItemSet.add(({ key }) => {
    if (sectionFills) clipStyler.createFromClipping(key, { items: { All: { style: 'Section' } } });
  });
  const toggleFills = () => {
    sectionFills = !sectionFills;
    clipStyler.visible = sectionFills;
    if (sectionFills) {
      for (const [key] of clipper.list) {
        if (!clipStyler.list.has(key)) clipStyler.createFromClipping(key, { items: { All: { style: 'Section' } } });
      }
    }
    updateToolbar();
  };

  // Outline the selection (Outliner, post-processing based)
  const outliner = components.get(OBF.Outliner);
  outliner.world = world;
  outliner.color = new THREE.Color('#f07d1a');
  outliner.fillColor = new THREE.Color('#f07d1a');
  outliner.fillOpacity = 0.15;
  outliner.enabled = false;
  const syncOutline = async () => {
    outliner.clean();
    if (outliner.enabled) await outliner.addItems(selection());
  };
  highlighter.events.select.onHighlight.add(() => void syncOutline());
  highlighter.events.select.onClear.add(() => outliner.clean());
  const toggleOutline = async () => {
    outliner.enabled = !outliner.enabled;
    await syncOutline();
    updateToolbar();
  };

  // Note pins (Marker) placed with the GPU picker (FastModelPicker)
  const marker = components.get(OBF.Marker);
  marker.threshold = 10;
  marker.color = '#f07d1a';
  const picker = components.get(OBC.FastModelPickers).get(world);
  const pins = new Set<string>();
  const addPin = async () => {
    const point = await picker.getPointAt();
    if (!point) return;
    const text = window.prompt('Note for this pin', '');
    if (text === null) return;
    const el = document.createElement('div');
    el.className = 'savora-pin';
    el.textContent = text || '📍';
    el.title = 'Click to remove';
    const id = marker.create(world, el, point);
    if (!id) return;
    pins.add(id);
    el.addEventListener('click', () => {
      marker.delete(id);
      pins.delete(id);
    });
  };
  const clearPins = () => {
    for (const id of pins) marker.delete(id);
    pins.clear();
  };

  // Sun shadows (ShadowedScene)
  const toggleShadows = async () => {
    world.scene.shadowsEnabled = !world.scene.shadowsEnabled;
    if (world.scene.shadowsEnabled) await world.scene.updateShadows();
    updateToolbar();
  };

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
  // Snap settings shared by all measurement tools (SnapResolvers)
  const snapOptions: Array<[string, FRAGS.SnappingClass]> = [
    ['Point', FRAGS.SnappingClass.POINT],
    ['Line', FRAGS.SnappingClass.LINE],
    ['Face', FRAGS.SnappingClass.FACE],
  ];
  let snaps: FRAGS.SnappingClass[] = snap;
  const setSnaps = (classes: FRAGS.SnappingClass[]) => {
    snaps = classes;
    length.snappings = classes;
    angle.snappings = classes;
    area.snappings = classes;
  };
  setSnaps(snap);
  components.get(OBC.SnapResolvers).get().precision = 'full';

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
    else if (tool === 'pin') void addPin();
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
      else if (tool !== 'select' && tool !== 'pin') measurers[tool].delete();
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
    clearPins();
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
          ${btn('Note', 'tabler:map-pin-plus', () => setTool('pin'), tool === 'pin')}
          ${btn('Clear', 'mdi:delete-sweep-outline', clearMeasurements)}
        </bim-toolbar-section>
        <bim-toolbar-section label="Display" icon="tabler:palette">
          <bim-button vertical label="Display" icon="tabler:adjustments">
            <bim-context-menu style="gap: 0.5rem; padding: 0.5rem; min-width: 14rem;">
              <bim-dropdown label="Render style" required @change=${({ target }: { target: BUI.Dropdown }) => {
                world.renderer!.postproduction.style = Number(target.value[0]) as OBF.PostproductionAspect;
              }}>
                ${styles.map(([label, value]) => BUI.html`<bim-option label=${label} value=${value} ?checked=${world.renderer!.postproduction.style === value}></bim-option>`)}
              </bim-dropdown>
              <bim-checkbox label="Grid" ?checked=${engine.grid.visible} @change=${({ target }: { target: BUI.Checkbox }) => (engine.grid.visible = target.checked)}></bim-checkbox>
              <bim-checkbox label="Outline selection" ?checked=${outliner.enabled} @change=${toggleOutline}></bim-checkbox>
              <bim-checkbox label="Sun shadows" ?checked=${world.scene.shadowsEnabled} @change=${toggleShadows}></bim-checkbox>
              <bim-checkbox label="Section fills" ?checked=${sectionFills} @change=${toggleFills}></bim-checkbox>
              <bim-label style="font-weight:600">Measurement snapping</bim-label>
              ${snapOptions.map(([label, value]) => BUI.html`<bim-checkbox label=${label} ?checked=${snaps.includes(value)}
                @change=${({ target }: { target: BUI.Checkbox }) => setSnaps(target.checked ? [...snaps, value] : snaps.filter((v) => v !== value))}></bim-checkbox>`)}
            </bim-context-menu>
          </bim-button>
        </bim-toolbar-section>
      </bim-toolbar>`;
  }, {});

  viewport.append(toolbar);
  return { setTool };
}
