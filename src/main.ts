/**
 * Savora Viewer 2.0 – entry point.
 *
 * The shell is a standard That Open `bim-grid` layout:
 *   header | tabbed sidebar (sub-apps) | viewport (+ toolbar, view cube)
 * Each sub-app lives in src/apps/<name> and only wires stock That Open
 * components together. Savora-only tools written in React (Filter, QTO,
 * IDS Creator, AI) are mounted by src/apps/legacy.
 */
import * as BUI from '@thatopen/ui';
import * as BUIC from '@thatopen/ui-obc';
import './shell/theme.css';
import { createEngine } from './core/engine';
import { createViewerApi } from './core/viewerApi';
import { createHeader } from './shell/header';
import { createProgressOverlay } from './shell/progress';
import { createModelsPanel } from './apps/models';
import { createPropertiesPanel } from './apps/properties';
import { setupViewport } from './apps/viewport';
import { createIdsPanel } from './apps/ids/IdsChecker';
import { createBcfPanel } from './apps/bcf';
import { createViewsPanel } from './apps/views';
import { createAiBridge } from './apps/ai/aiBridge';
import { mountReactApps } from './apps/legacy/ReactApps';

type Layouts = ['main', 'focus'];

async function boot() {
  BUI.Manager.init();
  BUIC.Manager.init();
  document.documentElement.classList.add('bim-ui-light');

  const engine = await createEngine();
  const progress = createProgressOverlay();
  engine.viewport.append(progress.element);

  const grid = document.createElement('bim-grid') as BUI.Grid<Layouts>;
  grid.id = 'app';

  const header = createHeader({
    onToggleSidebar: () => (grid.layout = grid.layout === 'main' ? 'focus' : 'main'),
  });

  // Tabbed sidebar with one tab per sub-app (bim-tabs / bim-tab).
  const apps: Array<[name: string, icon: string, element: HTMLElement]> = [
    ['Models', 'mdi:layers-outline', createModelsPanel(engine, progress)],
    ['Properties', 'mdi:information-outline', createPropertiesPanel(engine)],
    ['IDS', 'mdi:file-check-outline', createIdsPanel(engine)],
    ['BCF', 'mdi:message-alert-outline', createBcfPanel(engine)],
    ['Views', 'tabler:layout-2', createViewsPanel(engine)],
  ];
  const sidebar = BUI.Component.create<BUI.Tabs>(
    () => BUI.html`
      <bim-tabs switchers-full class="savora-tabs">
        ${apps.map(([name, icon, element]) => BUI.html`<bim-tab name=${name} label=${name} icon=${icon}>${element}</bim-tab>`)}
      </bim-tabs>`,
  );
  sidebar.classList.add('savora-sidebar');

  grid.elements = { header, sidebar, viewport: engine.viewport } as never;
  grid.layouts = {
    main: {
      template: `
        "header header" auto
        "sidebar viewport" minmax(0, 1fr)
        / 26rem 1fr
      `,
    },
    focus: {
      template: `
        "header" auto
        "viewport" minmax(0, 1fr)
        / 1fr
      `,
    },
  };
  grid.layout = 'main';
  document.body.append(grid);

  setupViewport(engine);

  // Selecting an element jumps to the Properties tab
  engine.highlighter.events.select.onHighlight.add(() => {
    if (sidebar.tab !== 'Properties' && sidebar.tab !== 'IDS' && sidebar.tab !== 'BCF') sidebar.tab = 'Properties';
  });

  const viewerApi = createViewerApi(engine);
  const ai = createAiBridge(engine, viewerApi);
  mountReactApps({ viewerApi, ...ai });

  // Handy for debugging in the console
  Object.assign(window, { savora: { engine, viewerApi } });
}

boot().catch((error) => {
  console.error(error);
  document.body.innerHTML = `<pre style="padding:2rem;color:#b00">Savora failed to start:\n${String(error?.stack ?? error)}</pre>`;
});
