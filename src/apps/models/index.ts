/**
 * Models sub-app: load IFC/FRAG, models list, spatial tree and classifications.
 * Built from the That Open ModelsList, SpatialTree and Classifier examples.
 */
import * as OBC from '@thatopen/components';
import * as BUI from '@thatopen/ui';
import * as BUIC from '@thatopen/ui-obc';
import { type SavoraEngine, fitAll, loadFiles, pickFiles } from '../../core/engine';
import type { ProgressOverlay } from '../../shell/progress';

type GroupRow = { Classification: string; Name: string; Actions: string };

export function createModelsPanel(engine: SavoraEngine, progress: ProgressOverlay) {
  const { components, hider } = engine;

  const [modelsList] = BUIC.tables.modelsList({
    components,
    metaDataTags: ['schema'],
    actions: { download: true, visibility: true, dispose: true },
  });
  modelsList.style.maxHeight = '14rem';

  const [spatialTree, updateSpatialTree] = BUIC.tables.spatialTree({ components, models: [] });
  spatialTree.preserveStructureOnFilter = true;

  // Classifier groups (by category / storey) with isolate & hide actions
  const classifier = components.get(OBC.Classifier);
  const [groupsTable, updateGroups] = BUI.Component.create<BUI.Table<GroupRow>, object>((_state) => {
    const onCreated = (e?: Element) => {
      if (!e) return;
      const table = e as BUI.Table<GroupRow>;
      table.loadFunction = async () => {
        const data: BUI.TableGroupData<GroupRow>[] = [];
        for (const [classification, groups] of classifier.list) {
          const children: BUI.TableGroupData<GroupRow>[] = [];
          for (const [name] of groups) children.push({ data: { Name: name, Classification: classification, Actions: '' } });
          data.push({ data: { Name: classification, Classification: '', Actions: '' }, children });
        }
        return data;
      };
      table.loadData(true);
    };
    return BUI.html`<bim-table ${BUI.ref(onCreated)}></bim-table>`;
  }, {});
  groupsTable.hiddenColumns = ['Classification'];
  groupsTable.columns = ['Name', { name: 'Actions', width: 'auto' }];
  groupsTable.headersHidden = true;
  groupsTable.style.maxHeight = '20rem';
  groupsTable.dataTransform = {
    Actions: (_, row) => {
      const { Name, Classification } = row;
      if (!(Name && Classification)) return _;
      const group = classifier.list.get(Classification)?.get(Name);
      if (!group) return _;
      const run = (fn: (map: OBC.ModelIdMap) => Promise<void>) => async ({ target }: { target: BUI.Button }) => {
        target.loading = true;
        await fn(await group.get());
        target.loading = false;
      };
      return BUI.html`
        <bim-button icon="mdi:filter-variant" @click=${run((m) => hider.isolate(m))}><bim-tooltip><bim-label>Isolate</bim-label></bim-tooltip></bim-button>
        <bim-button icon="mdi:eye-off" @click=${run((m) => hider.set(false, m))}><bim-tooltip><bim-label>Hide</bim-label></bim-tooltip></bim-button>
        <bim-button icon="solar:cursor-bold" @click=${run((m) => engine.highlighter.highlightByID('select', m, true, true))}><bim-tooltip><bim-label>Select</bim-label></bim-tooltip></bim-button>`;
    },
  };

  const refreshClassifications = async () => {
    classifier.list.clear();
    if (engine.fragments.list.size === 0) return updateGroups();
    await classifier.byCategory({ classificationName: 'Categories' });
    await classifier.byIfcBuildingStorey({ classificationName: 'Storeys' });
    await classifier.byModel({ classificationName: 'Models' });
    updateGroups();
  };

  engine.onModelsChanged.add(() => {
    updateSpatialTree({ models: [...engine.fragments.list.values()] });
    void refreshClassifications();
  });

  const openFiles = async (accept: string) => {
    const files = await pickFiles(accept);
    if (!files.length) return;
    try {
      progress.show('Loading model…');
      await loadFiles(engine, files, (name, p) => progress.update(`Converting ${name}`, p));
    } catch (error) {
      console.error(error);
      progress.error(`Could not load file: ${(error as Error).message}`);
      return;
    }
    progress.hide();
  };

  return BUI.Component.create<BUI.Panel>(() => {
    const onSearch = (e: Event) => {
      spatialTree.queryString = (e.target as BUI.TextInput).value || null;
    };
    return BUI.html`
      <bim-panel>
        <bim-panel-section label="Import" icon="mage:box-3d-fill">
          <div style="display:flex; gap:0.375rem;">
            <bim-button label="Open IFC" icon="mage:box-3d-fill" @click=${() => openFiles('.ifc')}></bim-button>
            <bim-button label="Open FRAG" icon="mdi:cube-outline" @click=${() => openFiles('.frag')}></bim-button>
          </div>
          <bim-button label="Fit to models" icon="mdi:fit-to-screen-outline" @click=${() => fitAll(engine)}></bim-button>
        </bim-panel-section>
        <bim-panel-section label="Loaded models" icon="mdi:layers-outline">
          ${modelsList}
        </bim-panel-section>
        <bim-panel-section label="Spatial tree" icon="mdi:file-tree">
          <bim-text-input @input=${onSearch} placeholder="Search…" debounce="200"></bim-text-input>
          ${spatialTree}
        </bim-panel-section>
        <bim-panel-section label="Classifications" icon="mdi:shape-outline" collapsed>
          <bim-button label="Show all" icon="mdi:eye" @click=${() => hider.set(true)}></bim-button>
          ${groupsTable}
        </bim-panel-section>
      </bim-panel>`;
  });
}
