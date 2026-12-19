/**
 * Savora Viewer 2.0 – entry point.
 *
 * The shell is a standard That Open `bim-grid` layout:
 *   header | tabbed sidebar (sub-apps) | viewport (+ toolbar, view cube)
 * Each sub-app lives in src/apps/<name> and only wires stock That Open
 * components together. Savora-only tools written in React (Filter, QTO,
 * IDS Creator) are mounted by src/apps/legacy.
 */
import * as BUI from '@thatopen/ui';
import * as BUIC from '@thatopen/ui-obc';
import '@fontsource-variable/plus-jakarta-sans';
import './shell/theme.css';
import { registerIcons } from './shell/icons';
import { createEngine, enablePostproduction } from './core/engine';
import { createViewerApi } from './core/viewerApi';
import { createHeader } from './shell/header';
import { createProgressOverlay } from './shell/progress';
import { createModelsPanel } from './apps/models';
import { createPropertiesPanel } from './apps/properties';
import { setupViewport } from './apps/viewport';
import { createIdsPanel } from './apps/ids/IdsChecker';
import { createBcfPanel } from './apps/bcf';
import { createViewsPanel } from './apps/views';
import { createDrawingsApp } from './apps/drawings';
import { createSearchPanel } from './apps/search';
import { createDataPanel } from './apps/data';
import { mountReactApps } from './apps/legacy/ReactApps';

type Layouts = ['main', 'focus', 'sheets', 'focusSheets'];

const SIDEBAR_W = '23rem';
const RAIL_W = '4.5rem';

async function boot() {
  registerIcons();
  BUI.Manager.init();
  BUIC.Manager.init();
  document.documentElement.classList.add('bim-ui-light');

  const engine = await createEngine();
  const progress = createProgressOverlay();
  engine.viewport.append(progress.element);

  const grid = document.createElement('bim-grid') as BUI.Grid<Layouts>;
  grid.id = 'app';

  // Layout state: sidebar visible or not, sheet board visible or not.
  let sidebarOn = true;
  let sheetsOn = false;
  const applyLayout = () => {
    grid.layout = sidebarOn ? (sheetsOn ? 'sheets' : 'main') : sheetsOn ? 'focusSheets' : 'focus';
  };
  const header = createHeader({
    onToggleSidebar: () => setApp(current, true),
  });
  const drawings = createDrawingsApp(engine, (visible) => {
    sheetsOn = visible;
    applyLayout();
  });
  drawings.board.classList.add('savora-board');

  // Tabbed sidebar with one tab per sub-app (bim-tabs / bim-tab).
  const apps: Array<[name: string, icon: string, element: HTMLElement]> = [
    ['Models', 'mdi:layers-outline', createModelsPanel(engine, progress)],
    ['Properties', 'mdi:information-outline', createPropertiesPanel(engine)],
    ['Search', 'mdi:magnify', createSearchPanel(engine)],
    ['IDS', 'mdi:file-check-outline', createIdsPanel(engine)],
    ['BCF', 'mdi:message-alert-outline', createBcfPanel(engine)],
    ['Views', 'tabler:layout-2', createViewsPanel(engine)],
    ['Drawings', 'mdi:drawing', drawings.panel],
    ['Data', 'mdi:database-outline', createDataPanel(engine)],
  ];
  // Sub-app panels live in a bim-tabs (switchers hidden); the icon rail on the
  // left switches between them. Clicking the active app collapses the panel.
  const sidebar = BUI.Component.create<BUI.Tabs>(
    () => BUI.html`
      <bim-tabs switchers-hidden class="savora-tabs">
        ${apps.map(([name, icon, element]) => BUI.html`<bim-tab name=${name} label=${name} icon=${icon}>${element}</bim-tab>`)}
      </bim-tabs>`,
  );
  sidebar.classList.add('savora-sidebar');

  let current = apps[0][0];
  const [rail, updateRail] = BUI.Component.create<HTMLElement, object>((_s) => BUI.html`
    <nav class="savora-rail">
      ${apps.map(([name, icon]) => BUI.html`
        <bim-button vertical class=${`savora-rail-item${sidebarOn && current === name ? ' is-active' : ''}`} label=${name} icon=${icon}
          @click=${() => setApp(name, true)}></bim-button>`)}
    </nav>`, {});
  const setApp = (name: string, fromRail = false) => {
    if (fromRail && name === current) sidebarOn = !sidebarOn;
    else sidebarOn = true;
    current = name;
    sidebar.tab = name;
    applyLayout();
    updateRail();
  };

  grid.elements = { header, rail, sidebar, viewport: engine.viewport, board: drawings.board } as never;
  grid.layouts = {
    main: {
      template: `
        "header header header" auto
        "rail sidebar viewport" minmax(0, 1fr)
        / ${RAIL_W} ${SIDEBAR_W} 1fr
      `,
    },
    focus: {
      template: `
        "header header" auto
        "rail viewport" minmax(0, 1fr)
        / ${RAIL_W} 1fr
      `,
    },
    sheets: {
      template: `
        "header header header" auto
        "rail sidebar viewport" minmax(0, 1fr)
        "rail sidebar board" minmax(0, 1fr)
        / ${RAIL_W} ${SIDEBAR_W} 1fr
      `,
    },
    focusSheets: {
      template: `
        "header header" auto
        "rail viewport" minmax(0, 1fr)
        "rail board" minmax(0, 1fr)
        / ${RAIL_W} 1fr
      `,
    },
  };
  applyLayout();
  document.body.append(grid);

  await enablePostproduction(engine);
  setupViewport(engine);

  // Selecting an element jumps to the Properties tab
  engine.highlighter.events.select.onHighlight.add(() => {
    if (!['Properties', 'IDS', 'BCF'].includes(current)) setApp('Properties');
  });

  const viewerApi = createViewerApi(engine);
  mountReactApps({ viewerApi });

  // Handy for debugging in the console
  Object.assign(window, { savora: { engine, viewerApi } });
}

boot().catch((error) => {
  console.error(error);
  document.body.innerHTML = `<pre style="padding:2rem;color:#b00">Savora failed to start:\n${String(error?.stack ?? error)}</pre>`;
});
