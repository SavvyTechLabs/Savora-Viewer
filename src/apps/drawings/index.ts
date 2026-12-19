/**
 * Drawings sub-app: technical drawings generated from the model (plans and
 * elevations via EdgeProjector), annotations with the That Open DrawingEditor
 * (linear, angle, slope, leader, callout and block symbols), sheets on the
 * ui-obc SheetBoard and DXF export. Composed from the official DrawingEditor,
 * TechnicalDrawings and DrawingBlocks examples.
 */
import * as THREE from 'three';
import * as OBC from '@thatopen/components';
import * as OBF from '@thatopen/components-front';
import * as BUI from '@thatopen/ui';
import * as BUIC from '@thatopen/ui-obc';
import { type SavoraEngine, downloadBlob } from '../../core/engine';

type ToolKey = 'none' | 'linear' | 'angle' | 'slope' | 'leader' | 'callout' | 'block';
type Kind = 'plan' | 'north' | 'south' | 'east' | 'west';

const TOOLS: Record<Exclude<ToolKey, 'none'>, [string, new (c: OBC.Components) => OBF.DrawingTool]> = {
  linear: ['Linear dimension', OBF.LinearAnnotationsTool],
  angle: ['Angle', OBF.AngleAnnotationsTool],
  slope: ['Slope', OBF.SlopeAnnotationsTool],
  leader: ['Leader', OBF.LeaderAnnotationsTool],
  callout: ['Callout / cloud', OBF.CalloutAnnotationsTool],
  block: ['Symbol (block)', OBF.BlockAnnotationsTool],
};

const DIRECTIONS: Record<Exclude<Kind, 'plan'>, THREE.Vector3> = {
  north: new THREE.Vector3(0, 0, 1),
  south: new THREE.Vector3(0, 0, -1),
  east: new THREE.Vector3(-1, 0, 0),
  west: new THREE.Vector3(1, 0, 0),
};

const RED = 0xd32f2f;

/** Line geometry helper for block symbols. */
const lines = (pts: number[]) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pts), 3));
  return g;
};

export interface DrawingsApp {
  panel: HTMLElement;
  board: HTMLElement;
}

/** `showSheets` is called when the sheet board should be shown or hidden. */
export function createDrawingsApp(engine: SavoraEngine, showSheets: (visible: boolean) => void): DrawingsApp {
  const { components, world, fragments } = engine;
  const techDrawings = components.get(OBC.TechnicalDrawings);
  const edgeProjector = components.get(OBC.EdgeProjector);
  const clipper = components.get(OBC.Clipper);

  // Clipped items are skipped by the fragments worker (official recipe)
  fragments.list.onItemSet.add(({ value: model }) => {
    model.getClippingPlanesEvent = () => Array.from(world.renderer!.three.clippingPlanes) || [];
  });

  // ---- Editor + annotation tools ----
  const editor = components.get(OBF.DrawingEditor);
  editor.fonts.load(`${import.meta.env.BASE_URL}fonts/PlusJakartaSans-Medium.ttf`).catch((e) => console.warn('Drawing font failed to load', e));

  const tool = {
    linear: editor.use(OBF.LinearAnnotationsTool),
    angle: editor.use(OBF.AngleAnnotationsTool),
    slope: editor.use(OBF.SlopeAnnotationsTool),
    leader: editor.use(OBF.LeaderAnnotationsTool),
    callout: editor.use(OBF.CalloutAnnotationsTool),
    block: editor.use(OBF.BlockAnnotationsTool),
  };
  tool.linear.system.styles.set('default', { color: RED, fontSize: 0.3, textOffset: 0.4, tickSize: 0.25, extensionGap: 0.05, extensionOvershoot: 0.2, unit: OBC.Units.m, lineTick: OBC.NoTick, meshTick: OBC.FilledCircleTick });
  tool.angle.system.styles.set('default', { color: RED, fontSize: 0.3, textOffset: 0.5, tickSize: 0.25, extensionGap: 0.05, lineTick: OBC.NoTick, meshTick: OBC.FilledArrowTick });
  tool.callout.system.styles.set('default', { color: RED, fontSize: 0.3, textOffset: 0.1, tickSize: 0.25, enclosure: OBC.CloudEnclosure, meshTick: OBC.FilledArrowTick });
  tool.callout.onEnterText.add(({ isEdit, currentText }) => {
    setTimeout(() => tool.callout.submitText(window.prompt(isEdit ? 'Edit text' : 'Callout text', currentText) ?? currentText ?? 'Note'), 0);
  });

  // Block symbols: north arrow and level mark
  const blocks = tool.block.system;
  blocks.styles.set('NORTH', { color: 0x0b2a3c, textOffset: 0, fontSize: 0 });
  blocks.styles.set('LEVEL', { color: 0x0b2a3c, textOffset: 0, fontSize: 0 });
  const circle: number[] = [];
  for (let i = 0; i < 24; i++) {
    const a0 = (i / 24) * Math.PI * 2;
    const a1 = ((i + 1) / 24) * Math.PI * 2;
    circle.push(Math.cos(a0) * 0.8, 0, Math.sin(a0) * 0.8, Math.cos(a1) * 0.8, 0, Math.sin(a1) * 0.8);
  }
  blocks.define('NORTH', { lines: lines([...circle, 0, 0, 0.8, 0, 0, -1.2, 0, 0, -1.2, -0.3, 0, -0.7, 0, 0, -1.2, 0.3, 0, -0.7]) });
  blocks.define('LEVEL', { lines: lines([-0.4, 0, -0.4, 0, 0, 0, 0, 0, 0, 0.4, 0, -0.4, -0.4, 0, -0.4, 0.4, 0, -0.4, 0, 0, 0, 2, 0, 0]) });
  tool.block.activeBlock = 'NORTH';

  let activeTool: ToolKey = 'none';
  const setTool = (key: ToolKey) => {
    activeTool = key;
    editor.activeTool = key === 'none' ? null : TOOLS[key][1];
    // The model highlighter must not steal clicks while annotating
    engine.highlighter.enabled = key === 'none';
    updatePanel();
  };

  // ---- Sheet board (ui-obc) ----
  const [board] = BUI.Component.create<HTMLElement, object>((_s) => BUI.html`
    <bim-sheet-board class="savora-board"></bim-sheet-board>`, {});
  const sheetBoard = board as unknown as BUIC.SheetBoard;
  sheetBoard.components = components;
  const papers: BUI.PaperSpace[] = [];
  const render = () => sheetBoard.requestRender();
  for (const t of Object.values(tool)) {
    t.system.onCommit.add(render);
    t.system.onDelete.add(render);
  }
  editor.onDrawingMouseMove.add(render);

  // Clicks in the 3D view advance the active annotation tool
  world.renderer!.three.domElement.addEventListener('click', () => {
    if (activeTool !== 'none' && !paperEdit) {
      editor.step();
      render();
    }
  });

  // Paper-space editing (double-click a viewport on the sheet)
  let paperEdit = false;
  let activeVpEl: HTMLElement | null = null;
  const exitPaper = () => {
    editor.cancel();
    if (activeVpEl) editor.clearSource(activeVpEl);
    activeVpEl = null;
    editor.setSource(world);
    sheetBoard.exitEditMode();
    paperEdit = false;
    render();
    updatePanel();
  };
  board.addEventListener('viewportactivate', (e) => {
    const { drawingId, viewportId } = (e as CustomEvent<{ drawingId: string; viewportId: string }>).detail;
    const d = techDrawings.list.get(drawingId);
    const vp = d?.viewports.get(viewportId);
    if (!d || !vp) return;
    if (paperEdit) exitPaper();
    editor.activeDrawing = d;
    activeVpEl = sheetBoard.getViewportElement(drawingId, viewportId);
    if (activeVpEl) editor.setSource(activeVpEl, vp);
    sheetBoard.enterEditMode(drawingId, viewportId);
    paperEdit = true;
    updatePanel();
  });
  board.addEventListener('click', () => {
    if (paperEdit && editor.activeDrawing) {
      editor.step();
      render();
    }
  });
  board.addEventListener('viewportdxfexport', (e) => {
    const { dxf, drawingId, viewportId } = (e as CustomEvent<{ drawingId: string; viewportId: string; dxf: string }>).detail;
    const name = techDrawings.list.get(drawingId)?.viewports.get(viewportId)?.name ?? 'viewport';
    downloadBlob(new Blob([dxf], { type: 'application/dxf' }), `${name}.dxf`);
  });
  board.addEventListener('paperdxfexport', (e) => {
    const { paper, dxf } = (e as CustomEvent<{ paper: BUI.PaperSpace; dxf: string }>).detail;
    downloadBlob(new Blob([dxf], { type: 'application/dxf' }), `${paper.getAttribute('label') || 'sheet'}.dxf`);
  });

  window.addEventListener('keydown', (e) => {
    if ((e.target as HTMLElement)?.closest?.('input, textarea, bim-text-input')) return;
    if (activeTool === 'none' && !paperEdit) return;
    if (e.key === 'Escape') {
      const t = activeTool !== 'none' ? (tool[activeTool] as OBF.DrawingTool & { isIdle?: boolean }) : null;
      if (t && !(t.isIdle ?? true)) editor.cancel();
      else if (paperEdit) exitPaper();
      else setTool('none');
      render();
    }
    if (e.key === 'Delete') {
      editor.delete();
      render();
    }
  });

  // ---- Drawing creation ----
  const names = new Map<string, string>();
  let kind: Kind = 'plan';
  let cutHeight = 1.2;
  let depth = 4;
  let sectionClip: string | null = null;

  const modelBox = () => {
    const boxer = components.get(OBC.BoundingBoxer);
    boxer.list.clear();
    boxer.addFromModels();
    const box = boxer.get();
    boxer.list.clear();
    return box;
  };

  const createDrawing = async ({ target }: { target: BUI.Button }) => {
    if (fragments.list.size === 0) return;
    target.loading = true;
    try {
      const box = modelBox();
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const drawing = techDrawings.create(world);
      let label: string;
      if (kind === 'plan') {
        drawing.orientTo(new THREE.Vector3(0, -1, 0));
        drawing.three.position.set(0, cutHeight, 0);
        drawing.far = depth;
        label = `Plan +${cutHeight.toFixed(2)}`;
      } else {
        const dir = DIRECTIONS[kind];
        drawing.orientTo(dir);
        const start = center.clone().addScaledVector(dir, -(Math.max(size.x, size.z) / 2 + 1));
        drawing.three.position.copy(start);
        drawing.far = Math.max(size.x, size.z) + 2;
        label = `Elevation ${kind}`;
      }
      drawing.layers.create('Visible', { material: new THREE.LineBasicMaterial({ color: 0x000000 }) });
      drawing.layers.create('Hidden', { material: new THREE.LineDashedMaterial({ color: 0x888888, dashSize: 0.2, gapSize: 0.1 }), visible: false });
      drawing.layers.create('Annotations', { material: new THREE.LineBasicMaterial({ color: 0x000000 }) });
      drawing.activeLayer = 'Annotations';

      const map: OBC.ModelIdMap = {};
      for (const [modelId, model] of fragments.list) map[modelId] = new Set(await model.getItemsIdsWithGeometry());
      await drawing.addProjectionFromItems(map, { layers: { visible: 'Visible', hidden: 'Hidden' } });

      const half = Math.max(size.x, size.z) / 2 + 2;
      drawing.viewports.create({ left: -half, right: half, top: half, bottom: -half, scale: 100, name: label });
      names.set(drawing.uuid, label);
      editor.activeDrawing = drawing;
      editor.setSource(world);

      // Plans: hide everything above the cut, like the official example
      if (kind === 'plan') {
        if (sectionClip) await clipper.delete(world, sectionClip);
        drawing.three.updateWorldMatrix(true, false);
        const n = new THREE.Vector3(0, -1, 0).transformDirection(drawing.three.matrixWorld).normalize();
        const p = new THREE.Vector3().setFromMatrixPosition(drawing.three.matrixWorld).addScaledVector(n, -0.05);
        sectionClip = clipper.createFromNormalAndCoplanarPoint(world, n, p);
        const plane = clipper.list.get(sectionClip);
        if (plane) plane.visible = false;
      }
    } catch (error) {
      console.error(error);
      window.alert(`Could not create drawing: ${(error as Error).message}`);
    } finally {
      target.loading = false;
      updatePanel();
    }
  };

  const removeCut = async () => {
    if (sectionClip) await clipper.delete(world, sectionClip);
    sectionClip = null;
    updatePanel();
  };

  const addSheet = (size: string) => {
    const d = editor.activeDrawing;
    if (!d) return;
    const vp = [...d.viewports.values()][0];
    if (!vp) return;
    const paper = document.createElement('bim-paper-space') as BUI.PaperSpace;
    paper.setAttribute('size', size);
    paper.setAttribute('orientation', 'landscape');
    paper.setAttribute('label', names.get(d.uuid) ?? 'Sheet');
    paper.sheetNumber = `A-${String(papers.length + 1).padStart(2, '0')}`;
    paper.titleBlockTemplate = (mm, area) => BUI.html`
      <div style="width:100%;height:100%;border:${mm(0.7)} solid #0b2a3c;display:grid;grid-template-rows:1fr ${mm(18)};">
        <div style="overflow:hidden">${area}</div>
        <div style="border-top:${mm(0.5)} solid #0b2a3c;display:flex;align-items:center;gap:${mm(6)};padding:0 ${mm(4)};font-family:sans-serif;font-size:${mm(4)};color:#0b2a3c">
          <b>Savora</b><span>${names.get(d.uuid) ?? ''}</span><span style="margin-left:auto">${paper.sheetNumber} · 1:100</span>
        </div>
      </div>`;
    board.append(paper);
    papers.push(paper);
    requestAnimationFrame(() => {
      sheetBoard.addViewport(paper, d.uuid, vp.uuid, { x: 20, y: 20 });
      render();
    });
    setSheetVisible(true);
    updatePanel();
  };

  const exportDxf = () => {
    const d = editor.activeDrawing;
    if (!d) return;
    const dxf = components.get(OBC.DxfManager).exporter.export([{ drawing: d, viewports: [{}] }]);
    downloadBlob(new Blob([dxf], { type: 'application/dxf' }), `${names.get(d.uuid) ?? 'drawing'}.dxf`);
  };

  let sheetVisible = false;
  const setSheetVisible = (v: boolean) => {
    sheetVisible = v;
    showSheets(v);
    updatePanel();
    render();
  };

  const [panel, updatePanel] = BUI.Component.create<BUI.Panel, object>((_s) => {
    const active = editor.activeDrawing;
    return BUI.html`
      <bim-panel>
        <bim-panel-section label="New drawing" icon="tabler:ruler-measure">
          <bim-dropdown required label="Type" @change=${({ target }: { target: BUI.Dropdown }) => { kind = target.value[0] as Kind; updatePanel(); }}>
            ${(['plan', 'north', 'south', 'east', 'west'] as Kind[]).map((k) => BUI.html`<bim-option label=${k === 'plan' ? 'Floor plan' : `Elevation ${k}`} value=${k} ?checked=${kind === k}></bim-option>`)}
          </bim-dropdown>
          ${kind === 'plan' ? BUI.html`
            <bim-number-input label="Cut height (m)" step="0.1" .value=${cutHeight} @change=${({ target }: { target: BUI.NumberInput }) => (cutHeight = target.value)}></bim-number-input>
            <bim-number-input label="Depth below cut (m)" step="0.5" min="0.5" .value=${depth} @change=${({ target }: { target: BUI.NumberInput }) => (depth = target.value)}></bim-number-input>` : null}
          <bim-number-input slider label="Edge angle threshold (°)" min="1" max="90" step="1" .value=${edgeProjector.generator.angleThreshold}
            @change=${({ target }: { target: BUI.NumberInput }) => (edgeProjector.generator.angleThreshold = target.value)}></bim-number-input>
          <bim-button label="Project from model" icon="mdi:vector-polyline" ?disabled=${fragments.list.size === 0} @click=${createDrawing}></bim-button>
          ${sectionClip ? BUI.html`<bim-button label="Remove plan cut" icon="mdi:box-cutter-off" @click=${removeCut}></bim-button>` : null}
        </bim-panel-section>
        <bim-panel-section label="Drawings" icon="tabler:layout-2">
          ${techDrawings.list.size === 0 ? BUI.html`<bim-label class="savora-muted">No drawings yet.</bim-label>` : null}
          ${[...techDrawings.list.values()].map((d) => BUI.html`
            <bim-button label=${names.get(d.uuid) ?? 'Drawing'} ?active=${d === active} @click=${() => { editor.activeDrawing = d; updatePanel(); }}></bim-button>`)}
          ${active ? BUI.html`
            ${[...active.layers].filter(([n]) => n !== '0').map(([n, layer]) => BUI.html`
              <bim-checkbox label=${n} ?checked=${layer.visible} @change=${(e: Event) => { active.layers.setVisibility(n, (e.target as BUI.Checkbox).checked); render(); updatePanel(); }}></bim-checkbox>`)}
            <bim-button label="Export DXF" icon="mdi:file-cad" @click=${exportDxf}></bim-button>` : null}
        </bim-panel-section>
        <bim-panel-section label="Annotate" icon="mdi:draw">
          <bim-label class="savora-muted">${paperEdit ? 'Annotating on the sheet · Esc to leave' : 'Click in the 3D view to place points · Esc cancels · Delete removes the selected annotation'}</bim-label>
          <bim-dropdown required label="Tool" ?disabled=${!active} @change=${({ target }: { target: BUI.Dropdown }) => setTool(target.value[0] as ToolKey)}>
            <bim-option label="None" value="none" ?checked=${activeTool === 'none'}></bim-option>
            ${Object.entries(TOOLS).map(([k, [label]]) => BUI.html`<bim-option label=${label} value=${k} ?checked=${activeTool === k}></bim-option>`)}
          </bim-dropdown>
          ${activeTool === 'block' ? BUI.html`
            <bim-dropdown required label="Symbol" @change=${({ target }: { target: BUI.Dropdown }) => (tool.block.activeBlock = target.value[0] as string)}>
              <bim-option label="North arrow" value="NORTH" ?checked=${tool.block.activeBlock === 'NORTH'}></bim-option>
              <bim-option label="Level mark" value="LEVEL" ?checked=${tool.block.activeBlock === 'LEVEL'}></bim-option>
            </bim-dropdown>` : null}
          ${active && activeTool !== 'none' ? BUI.html`<bim-button label="Clear annotations" icon="mdi:delete-sweep-outline" @click=${() => { for (const t of Object.values(tool)) t.system.clear([active]); render(); }}></bim-button>` : null}
        </bim-panel-section>
        <bim-panel-section label="Sheets" icon="mdi:file-document-outline">
          <div style="display:flex; gap:0.375rem; flex-wrap:wrap;">
            <bim-button label="New A1 sheet" ?disabled=${!active} @click=${() => addSheet('A1')}></bim-button>
            <bim-button label="New A3 sheet" ?disabled=${!active} @click=${() => addSheet('A3')}></bim-button>
          </div>
          <bim-button label=${sheetVisible ? 'Hide sheets' : 'Show sheets'} icon="mdi:page-layout-body" @click=${() => setSheetVisible(!sheetVisible)}></bim-button>
          <bim-label class="savora-muted">Double-click a viewport on the sheet to annotate it. Use the sheet toolbar to export DXF.</bim-label>
        </bim-panel-section>
      </bim-panel>`;
  }, {});

  techDrawings.list.onItemSet.add(() => updatePanel());
  engine.onModelsChanged.add(() => updatePanel());

  return { panel, board };
}
