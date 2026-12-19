/** Savora app bar, built from That Open bim-buttons. */
import * as BUI from '@thatopen/ui';
import { appBus, type FloatingApp } from '../core/appBus';

export const SAVORA_VERSION = '2.0.0';

export function createHeader(opts: { onToggleSidebar: () => void }) {
  const [header, update] = BUI.Component.create<HTMLElement, object>((_state) => {
    const tool = (app: FloatingApp, label: string, icon: string, tip: string) => BUI.html`
      <bim-button label=${label} icon=${icon} ?active=${appBus.isOpen(app)} @click=${() => appBus.toggle(app)}><bim-tooltip><bim-label>${tip}</bim-label></bim-tooltip></bim-button>`;
    const toggleTheme = () => {
      const html = document.documentElement;
      const dark = html.classList.contains('bim-ui-dark');
      html.classList.toggle('bim-ui-dark', !dark);
      html.classList.toggle('bim-ui-light', dark);
      update();
    };
    const dark = document.documentElement.classList.contains('bim-ui-dark');
    return BUI.html`
      <div class="savora-header">
        <bim-button icon="mdi:menu" @click=${opts.onToggleSidebar}><bim-tooltip><bim-label>Toggle side panel</bim-label></bim-tooltip></bim-button>
        <div class="savora-logo"><img src="${import.meta.env.BASE_URL}savora-logo.png" alt="Savora" /></div>
        <span class="savora-title">Viewer ${SAVORA_VERSION}</span>
        <div class="spacer"></div>
        ${tool('filter', 'Filter', 'mdi:filter-cog-outline', 'Parametric model filter')}
        ${tool('qto', 'QTO', 'mdi:calculator-variant-outline', 'Quantity take-off & cost')}
        ${tool('idsCreator', 'IDS Creator', 'mdi:file-document-edit-outline', 'Create IDS specifications')}
        <bim-button icon=${dark ? 'tabler:sun' : 'tabler:moon'} @click=${toggleTheme}><bim-tooltip><bim-label>Toggle theme</bim-label></bim-tooltip></bim-button>
        <bim-button icon="mdi:github" @click=${() => window.open('https://github.com/SavvyTechLabs/Savora-Viewer', '_blank', 'noopener')}><bim-tooltip><bim-label>About / report a bug</bim-label></bim-tooltip></bim-button>
      </div>`;
  }, {});
  appBus.subscribe(() => update());
  return header;
}
