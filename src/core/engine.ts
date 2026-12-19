/**
 * Savora engine core.
 *
 * Everything here is That Open Engine standard setup (copied from the official
 * engine_components examples). Savora-specific code should live in src/apps.
 */
import * as THREE from 'three';
import * as OBC from '@thatopen/components';
import * as OBF from '@thatopen/components-front';
import * as BUI from '@thatopen/ui';
// Bundled worker that always matches the installed @thatopen/fragments version.
import fragmentsWorkerUrl from '@thatopen/fragments/worker?url';

export type SavoraWorld = OBC.SimpleWorld<OBC.ShadowedScene, OBC.OrthoPerspectiveCamera, OBF.PostproductionRenderer>;

export interface SavoraEngine {
  components: OBC.Components;
  world: SavoraWorld;
  viewport: BUI.Viewport;
  fragments: OBC.FragmentsManager;
  ifcLoader: OBC.IfcLoader;
  highlighter: OBF.Highlighter;
  hider: OBC.Hider;
  grid: OBC.SimpleGrid;
  /** Fires whenever the set of loaded models changes. */
  onModelsChanged: OBC.Event<void>;
}

export const SELECT_COLOR = new THREE.Color('#EF6B16'); // Savora orange (logo)

export async function createEngine(): Promise<SavoraEngine> {
  const components = new OBC.Components();
  const worlds = components.get(OBC.Worlds);
  const world = worlds.create<OBC.ShadowedScene, OBC.OrthoPerspectiveCamera, OBF.PostproductionRenderer>();
  world.name = 'main';

  const viewport = document.createElement('bim-viewport') as BUI.Viewport;
  viewport.classList.add('savora-viewport');

  // ShadowedScene = SimpleScene + optional cascaded sun shadows (off by default)
  world.scene = new OBC.ShadowedScene(components);
  world.scene.three.background = null;

  world.renderer = new OBF.PostproductionRenderer(components, viewport);
  // The That Open credit lives in the header ("Built on That Open Engine") instead.
  world.renderer.showLogo = false;
  world.camera = new OBC.OrthoPerspectiveCamera(components);
  await world.camera.controls.setLookAt(30, 20, 30, 0, 0, 0);

  components.init();

  const grid = components.get(OBC.Grids).create(world);
  grid.config.color.set(0x5c6b7a);

  world.renderer.three.shadowMap.enabled = true;
  world.renderer.three.shadowMap.type = THREE.VSMShadowMap;
  world.scene.setup({ shadows: { cascade: 1, resolution: 2048 } });
  world.scene.three.background = null;
  world.scene.shadowsEnabled = false;
  world.scene.distanceRenderer.excludedObjects.add(grid.three);


  // Postproduction is switched on by enablePostproduction() once the viewport is
  // in the page; enabling it on a zero-size canvas clears zero-size render
  // targets (GL_INVALID_FRAMEBUFFER_OPERATION warnings).
  world.dynamicAnchor = false;

  // Fragments
  const fragments = components.get(OBC.FragmentsManager);
  fragments.init(fragmentsWorkerUrl);

  // Per-material clipping so ClipStyler fills sit exactly on the cut.
  // Must be set before any plane is created; the Clipper then assigns its
  // plane list to every fragment material by itself
  // (it only subscribes to fragment materials once fragments are initialised).
  components.get(OBC.Clipper).localClippingPlanes = true;
  world.camera.controls.addEventListener('update', () => fragments.core.update());
  world.camera.controls.addEventListener('rest', () => {
    if (world.scene.shadowsEnabled) void world.scene.updateShadows();
  });
  world.onCameraChanged.add((camera) => {
    for (const [, model] of fragments.list) model.useCamera(camera.three);
    fragments.core.update(true);
    world.renderer?.postproduction.updateCamera();
  });

  const onModelsChanged = new OBC.Event<void>();
  fragments.list.onItemSet.add(({ value: model }) => {
    model.useCamera(world.camera.three);
    world.scene.three.add(model.object);
    // Let the worker skip items that are fully clipped away
    model.getClippingPlanesEvent = () => [...world.renderer!.clippingPlanes];
    // Shadows (only rendered when world.scene.shadowsEnabled)
    for (const child of model.object.children) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
    model.tiles.onItemSet.add(({ value: mesh }) => {
      if ('isMesh' in mesh) {
        const mat = (mesh as THREE.Mesh).material as THREE.Material[];
        if (mat[0]?.opacity === 1) {
          mesh.castShadow = true;
          mesh.receiveShadow = true;
        }
      }
    });
    fragments.core.update(true);
    onModelsChanged.trigger();
  });
  fragments.list.onItemDeleted.add(() => onModelsChanged.trigger());

  // Remove z-fighting (official recipe)
  fragments.core.models.materials.list.onItemSet.add(({ value: material }) => {
    if (!('isLodMaterial' in material && material.isLodMaterial)) {
      material.polygonOffset = true;
      material.polygonOffsetUnits = 1;
      material.polygonOffsetFactor = Math.random();
    }
  });

  // IFC loader with the locally hosted, version-matched web-ifc wasm
  const ifcLoader = components.get(OBC.IfcLoader);
  await ifcLoader.setup({
    autoSetWasm: false,
    wasm: { path: new URL(`${import.meta.env.BASE_URL}web-ifc/`, window.location.href).href, absolute: true },
  });

  // Picking, selection, hover & outline
  components.get(OBC.Raycasters).get(world);
  const highlighter = components.get(OBF.Highlighter);
  highlighter.setup({
    world,
    selectMaterialDefinition: { color: SELECT_COLOR, opacity: 1, transparent: false, renderedFaces: 0 },
  });
  highlighter.zoomToSelection = false;

  const hoverer = components.get(OBF.Hoverer);
  hoverer.world = world;
  hoverer.enabled = true;
  hoverer.material = new THREE.MeshBasicMaterial({ color: 0xef6b16, transparent: true, opacity: 0.25, depthTest: false });

  const hider = components.get(OBC.Hider);

  // Default IDS / BCF / Views / Viewpoints wiring
  components.get(OBC.Views).world = world;
  components.get(OBC.Viewpoints).world = world;

  return { components, world, viewport, fragments, ifcLoader, highlighter, hider, grid, onModelsChanged };
}

/** Original IFC files by model id (used by the IFC splitter / extractor). */
export const ifcSources = new Map<string, File>();

/** Deferred postproduction pipeline (That Open default look). Call after the viewport is laid out. */
export async function enablePostproduction(engine: SavoraEngine) {
  const { viewport, world } = engine;
  for (let i = 0; i < 60 && (viewport.clientWidth === 0 || viewport.clientHeight === 0); i++) {
    await new Promise(requestAnimationFrame);
  }
  world.renderer!.resize();
  const { postproduction } = world.renderer!;
  postproduction.enabled = true;
  void postproduction.deferred;
  postproduction.mode = OBF.PostproductionMode.DEFERRED;
  postproduction.style = OBF.PostproductionAspect.COLOR_PEN_SHADOWS;
  postproduction.basePass.isolatedMaterials.push(engine.grid.material);
}

/** Loads .ifc or .frag files with progress. Returns created model ids. */
export async function loadFiles(
  engine: SavoraEngine,
  files: Iterable<File>,
  onProgress?: (file: string, progress: number) => void,
): Promise<string[]> {
  const ids: string[] = [];
  for (const file of files) {
    const buffer = new Uint8Array(await file.arrayBuffer());
    const baseName = file.name.replace(/\.(ifc|frag)$/i, '');
    let modelId = baseName;
    let n = 1;
    while (engine.fragments.list.has(modelId)) modelId = `${baseName} (${++n})`;
    if (/\.frag$/i.test(file.name)) {
      await engine.fragments.core.load(buffer, { modelId });
    } else {
      await engine.ifcLoader.load(buffer, false, modelId, {
        processData: { progressCallback: (p: number) => onProgress?.(file.name, p) },
      });
      ifcSources.set(modelId, file);
    }
    ids.push(modelId);
  }
  await fitAll(engine);
  return ids;
}

export async function fitAll(engine: SavoraEngine) {
  await engine.fragments.core.update(true);
  await engine.world.camera.fitToItems();
}

export async function downloadModel(engine: SavoraEngine, modelId: string) {
  const model = engine.fragments.list.get(modelId);
  if (!model) return;
  const buffer = await model.getBuffer(false);
  downloadBlob(new Blob([buffer]), `${modelId}.frag`);
}

export function downloadBlob(blob: Blob, fileName: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function pickFiles(accept: string, multiple = true): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;
    input.onchange = () => resolve(Array.from(input.files ?? []));
    input.click();
  });
}
