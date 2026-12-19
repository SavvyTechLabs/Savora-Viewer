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
      <header class="savora-header">
        <div class="savora-brand" @click=${opts.onToggleSidebar} title="Toggle side panel">
          <img class="savora-brand-mark" src="${import.meta.env.BASE_URL}savora-icon.png" alt="" />
          <span class="savora-brand-name">Savora</span>
          <span class="savora-brand-tag">Viewer ${SAVORA_VERSION}</span>
        </div>
        <a class="savora-credit" href="https://github.com/ThatOpen" target="_blank" rel="noopener">
          Built on <strong>That Open Engine</strong>
        </a>
        <div class="spacer"></div>
        <div class="savora-segment">
          ${tool('filter', 'Filter', 'mdi:filter-cog-outline', 'Parametric model filter')}
          ${tool('qto', 'QTO', 'mdi:calculator-variant-outline', 'Quantity take-off & cost')}
          ${tool('idsCreator', 'IDS Creator', 'mdi:file-document-edit-outline', 'Create IDS specifications')}
        </div>
        <div class="savora-header-icons">
          <bim-button icon=${dark ? 'tabler:sun' : 'tabler:moon'} @click=${toggleTheme}><bim-tooltip><bim-label>${dark ? 'Light mode' : 'Dark mode'}</bim-label></bim-tooltip></bim-button>
          <bim-button icon="mdi:github" @click=${() => window.open('https://github.com/SavvyTechLabs/Savora-Viewer', '_blank', 'noopener')}><bim-tooltip><bim-label>About / report a bug</bim-label></bim-tooltip></bim-button>
        </div>
      </header>`;
  }, {});
  appBus.subscribe(() => update());
  return header;
}
