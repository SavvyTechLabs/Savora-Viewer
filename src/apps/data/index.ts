/**
 * Data sub-app (new in 2.0): other data types next to BIM models.
 *  - Point clouds (That Open PointCloudLoader, Potree 2.0 format)
 *  - Gaussian splats (SplatLoader, .ply)
 *  - Civil alignments (CivilNavigators + CivilCrossSectionNavigator)
 *  - IFC splitter / extractor (@thatopen/fragments/ifc-splitter), all in the browser
 * Composed from the official PointCloudLoader, SplatLoader, CivilNavigators examples.
 */
import * as THREE from 'three';
import * as OBC from '@thatopen/components';
import * as OBF from '@thatopen/components-front';
import * as BUI from '@thatopen/ui';
import { IfcSplitter, IfcDecoderStream } from '@thatopen/fragments/ifc-splitter';
import { type SavoraEngine, downloadBlob, ifcSources, pickFiles } from '../../core/engine';

/** Browser IO for the IFC splitter: read from File objects, write to downloads. */
function browserSplitterIO(inputs: Map<string, File>) {
  return {
    async readableStream(path: string) {
      const file = inputs.get(path);
      if (!file) throw new Error(`Unknown file ${path}`);
      return file.stream().pipeThrough(new IfcDecoderStream());
    },
    async writableStream(path: string) {
      const parts: string[] = [];
      return new WritableStream<string>({
        write: (chunk) => void parts.push(chunk),
        close: () => downloadBlob(new Blob(parts, { type: 'application/x-step' }), path),
      });
    },
  };
}

export function createDataPanel(engine: SavoraEngine) {
  const { components, world, fragments, highlighter } = engine;
  let status = '';
  const setStatus = (text: string) => {
    status = text;
    update();
  };

  // ---------- Point clouds ----------
  const pcl = components.get(OBF.PointCloudLoader);
  pcl.world = world;
  const localRequestManager = (files: Map<string, File>): OBF.PointCloudRequestManager => ({
    getUrl: (url: string) => `local/${url}`,
    async fetch(input: RequestInfo | URL, init?: RequestInit) {
      const url = typeof input === 'string' ? input : input.toString();
      const name = url.split(/[\\/]/).pop()!.split('?')[0];
      const file = files.get(name);
      if (!file) return new Response(null, { status: 404 });
      const match = new Headers(init?.headers).get('Range')?.match(/bytes=(\d+)-(\d*)/);
      if (!match) return new Response(file);
      const start = Number(match[1]);
      const end = match[2] ? Number(match[2]) + 1 : file.size;
      return new Response(file.slice(start, end), { status: 206 });
    },
  });
  const loadPointCloud = async () => {
    const list = await pickFiles('.json,.bin', true);
    if (!list.length) return;
    const files = new Map(list.map((f) => [f.name, f]));
    const missing = ['metadata.json', 'hierarchy.bin', 'octree.bin'].filter((n) => !files.has(n));
    if (missing.length) return setStatus(`Missing Potree 2.0 files: ${missing.join(', ')}`);
    const cloud = await pcl.load(
      { url: 'local', requestManager: localRequestManager(files) },
      { id: `Point cloud ${pcl.list.size + 1}`, fitCamera: true },
    );
    const diag = cloud.box.getSize(new THREE.Vector3()).length() || 100;
    world.camera.three.far = Math.max(world.camera.three.far, diag * 200);
    world.camera.three.updateProjectionMatrix();
    setStatus('');
  };

  // ---------- Gaussian splats ----------
  const splats = components.get(OBF.SplatLoader);
  splats.world = world;
  const loadSplat = async () => {
    const [file] = await pickFiles('.ply', false);
    if (!file) return;
    const splat = await splats.load({ fileBytes: new Uint8Array(await file.arrayBuffer()) }, { id: file.name });
    const center = splat.box.getCenter(new THREE.Vector3());
    const r = splat.box.getSize(new THREE.Vector3()).length() / 2 || 8;
    await world.camera.controls.setLookAt(center.x + r, center.y + r * 0.7, center.z + r, center.x, center.y, center.z, true);
    update();
  };

  // ---------- Civil alignments ----------
  const navigators = components.get(OBF.CivilNavigators);
  const navigator = navigators.create('savora-absolute');
  (navigator as unknown as { world: OBC.World }).world = world;
  // Created lazily: the cross-section navigator owns a clipping plane
  let crossSection: OBF.CivilCrossSectionNavigator | null = null;
  const getCrossSection = () => {
    if (!crossSection) {
      crossSection = components.get(OBF.CivilCrossSectionNavigator);
      crossSection.world = world;
    }
    return crossSection;
  };
  const sphere = new THREE.Sphere(undefined, 20);
  navigator.onMarkerChange.add(({ point }) => {
    sphere.center.copy(point);
    void world.camera.controls.fitToSphere(sphere, true);
  });
  let alignments: THREE.Group | null = null;
  let alignmentIndex = 0;
  let stations = false;
  const showAlignments = async () => {
    for (const model of fragments.list.values()) {
      const group = await model.getAlignments();
      if (!group.children.length) continue;
      alignments = group;
      world.scene.three.add(group);
      navigator.alignments.push(group);
    }
    navigator.updateAlignments();
    if (!alignments) return setStatus('No IFC alignments found in the loaded models.');
    navigator.highlight(alignments.children[0] as THREE.Group);
    setStatus('');
  };
  const current = () => alignments?.children[alignmentIndex] as THREE.Group | undefined;
  let crossTimer: ReturnType<typeof setTimeout> | undefined;
  const moveTo = (percentage: number) => {
    const alignment = current();
    if (!alignment) return;
    const p = OBF.CivilUtils.alignmentPercentageToPoint(alignment, percentage / 100);
    if (!p) return;
    sphere.center.copy(p.point);
    void world.camera.controls.fitToSphere(sphere, true);
    navigator.setMarkerAtPoint(p, 'select');
    const cs = getCrossSection();
    cs.set(p.point, p.normal);
    cs.sectionVisible = false;
    clearTimeout(crossTimer);
    crossTimer = setTimeout(() => cs.plane.enabled && cs.update(), 800);
  };
  const toggleStations = () => {
    const alignment = current();
    if (!alignment) return;
    stations = !stations;
    navigator.clearStations();
    if (stations) {
      navigator.createStations(alignment);
      navigator.updateStations();
    }
    update();
  };
  const toggleCrossSection = () => {
    const cs = getCrossSection();
    cs.plane.enabled = !cs.plane.enabled;
    cs.sectionVisible = cs.plane.enabled;
    if (cs.plane.enabled) cs.update();
    update();
  };

  // ---------- IFC splitter ----------
  let parts = 4;
  const splitIfc = async ({ target }: { target: BUI.Button }) => {
    const [file] = await pickFiles('.ifc', false);
    if (!file) return;
    target.loading = true;
    try {
      const splitter = new IfcSplitter(browserSplitterIO(new Map([[file.name, file]])));
      const base = file.name.replace(/\.ifc$/i, '');
      const result = await splitter.split(file.name, parts, (g) => `${base}_part${g + 1}.ifc`);
      setStatus(`Split ${file.name} into ${result.size} IFC files.`);
    } catch (e) {
      setStatus(`Split failed: ${String(e)}`);
    } finally {
      target.loading = false;
    }
  };
  const extractSelection = async ({ target }: { target: BUI.Button }) => {
    const selection = highlighter.selection.select ?? {};
    const entries = Object.entries(selection).filter(([id, ids]) => ids.size && ifcSources.has(id));
    if (!entries.length) return setStatus('Select elements in a model that was opened from an .ifc file.');
    target.loading = true;
    try {
      for (const [modelId, ids] of entries) {
        const file = ifcSources.get(modelId)!;
        const splitter = new IfcSplitter(browserSplitterIO(new Map([[file.name, file]])));
        await splitter.extract(file.name, [...ids], `${modelId}_selection.ifc`);
      }
      setStatus('Selection exported as IFC.');
    } catch (e) {
      setStatus(`Export failed: ${String(e)}`);
    } finally {
      target.loading = false;
    }
  };

  const listRows = <T>(items: Map<string, T>, remove: (id: string) => void) =>
    [...items.keys()].map(
      (id) => BUI.html`<div style="display:flex; align-items:center; gap:0.25rem;">
        <bim-label style="flex:1">${id}</bim-label>
        <bim-button icon="mdi:delete-outline" @click=${() => {
          remove(id);
          update();
        }}><bim-tooltip><bim-label>Remove</bim-label></bim-tooltip></bim-button>
      </div>`,
    );

  const [panel, update] = BUI.Component.create<BUI.Panel, object>((_s) => BUI.html`
    <bim-panel>
      ${status ? BUI.html`<bim-panel-section><bim-label icon="mdi:information-outline" style="white-space:normal">${status}</bim-label></bim-panel-section>` : null}
      <bim-panel-section label="Point clouds" icon="mdi:dots-hexagon">
        <bim-label class="savora-muted" style="white-space:normal">Potree 2.0: pick metadata.json, hierarchy.bin and octree.bin together. Convert LAS/LAZ/E57 with PotreeConverter 2.</bim-label>
        <bim-button label="Open point cloud" icon="mdi:folder-open-outline" @click=${loadPointCloud}></bim-button>
        ${listRows(pcl.list, (id) => pcl.remove(id))}
        <bim-number-input slider label="Point budget (millions)" min="0.5" max="10" step="0.5" value=${pcl.settings.pointBudget / 1e6}
          @change=${({ target }: { target: BUI.NumberInput }) => (pcl.settings.pointBudget = target.value * 1e6)}></bim-number-input>
        <bim-checkbox label="Eye-dome lighting" ?checked=${pcl.settings.edl}
          @change=${({ target }: { target: BUI.Checkbox }) => (pcl.settings.edl = target.checked)}></bim-checkbox>
      </bim-panel-section>
      <bim-panel-section label="Gaussian splats" icon="mdi:blur">
        <bim-button label="Open splat (.ply)" icon="mdi:folder-open-outline" @click=${loadSplat}></bim-button>
        ${listRows(splats.list, (id) => splats.remove(id))}
        <bim-number-input slider label="Level of detail" min="0.1" max="4" step="0.05" value=${splats.lodQuality}
          @change=${({ target }: { target: BUI.NumberInput }) => (splats.lodQuality = target.value)}></bim-number-input>
      </bim-panel-section>
      <bim-panel-section label="Civil alignments" icon="mdi:road-variant" collapsed>
        <bim-button label="Show alignments" icon="mdi:vector-polyline" @click=${showAlignments}></bim-button>
        ${alignments ? BUI.html`
          <bim-number-input slider label="Alignment" min="1" max=${alignments.children.length} step="1" value=${alignmentIndex + 1}
            @change=${({ target }: { target: BUI.NumberInput }) => {
              alignmentIndex = target.value - 1;
              const a = current();
              if (a) navigator.highlight(a);
            }}></bim-number-input>
          <bim-number-input slider label="Position along alignment (%)" min="0" max="100" step="0.5" value="0"
            @change=${({ target }: { target: BUI.NumberInput }) => moveTo(target.value)}></bim-number-input>
          <div style="display:flex; gap:0.375rem; flex-wrap:wrap;">
            <bim-button label="Stations" icon="mdi:map-marker-distance" ?active=${stations} @click=${toggleStations}></bim-button>
            <bim-button label="Cross section" icon="mdi:box-cutter" ?active=${Boolean(crossSection?.plane.enabled)} @click=${toggleCrossSection}></bim-button>
          </div>` : null}
      </bim-panel-section>
      <bim-panel-section label="IFC tools" icon="mdi:content-cut" collapsed>
        <bim-number-input label="Parts" min="2" max="32" step="1" value=${parts}
          @change=${({ target }: { target: BUI.NumberInput }) => (parts = target.value)}></bim-number-input>
        <bim-button label="Split an IFC file…" icon="mdi:call-split" @click=${splitIfc}></bim-button>
        <bim-button label="Export selection as IFC" icon="mdi:export" @click=${extractSelection}></bim-button>
      </bim-panel-section>
    </bim-panel>`, {});
  return panel;
}
