/**
 * BCF sub-app (new in 2.0): issues/topics with viewpoints and comments.
 * Composed from the That Open BCFTopics component and ui-obc topic tables,
 * forms and sections (copied from the official TopicsList example).
 */
import * as OBC from '@thatopen/components';
import * as BUI from '@thatopen/ui';
import * as BUIC from '@thatopen/ui-obc';
import { type SavoraEngine, downloadBlob, pickFiles } from '../../core/engine';

const AUTHOR_KEY = 'savora.bcf.author';

export function createBcfPanel(engine: SavoraEngine) {
  const { components, world } = engine;
  const topics = components.get(OBC.BCFTopics);
  topics.setup({
    author: localStorage.getItem(AUTHOR_KEY) || 'savora.user@example.com',
    version: '3',
    types: new Set(['Clash', 'Issue', 'Information', 'Request', 'Remark']),
    statuses: new Set(['Open', 'In Progress', 'Resolved', 'Closed']),
    labels: new Set(['Architecture', 'Structure', 'MEP', 'IDS', 'QTO']),
  });

  // Every new topic gets a viewpoint of the current camera + selection
  const viewpoints = components.get(OBC.Viewpoints);
  topics.list.onItemSet.add(async ({ value: topic }) => {
    if (topic.viewpoints.size > 0) return;
    const viewpoint = viewpoints.create();
    viewpoint.world = world;
    await viewpoint.updateCamera();
    const selection = engine.highlighter.selection.select ?? {};
    const guids = await engine.fragments.modelIdMapToGuids(selection);
    viewpoint.selectionComponents.add(...guids);
    topic.viewpoints.add(viewpoint.guid);
  });

  const [topicsList] = BUIC.tables.topicsList({ components });
  topicsList.selectableRows = true;

  // Topic statistics (ui-obc topicsChart) – refreshes with the topic list
  const [topicsChart, updateTopicsChart] = BUIC.charts.topicsChart({ components, type: 'pie', addLabels: false });
  topicsChart.borderColor = '#00000000';
  const [topicsLegend] = BUIC.charts.labels({ charts: [topicsChart] });
  topics.list.onItemSet.add(() => updateTopicsChart());
  topics.list.onItemUpdated.add(() => updateTopicsChart());
  topics.list.onItemDeleted.add(() => updateTopicsChart());

  const [topicForm, updateTopicForm] = BUIC.forms.topic({ components });
  const modal = BUI.Component.create<HTMLDialogElement>(
    () => BUI.html`
      <dialog class="savora-dialog">
        <bim-panel style="width: 24rem;">${topicForm}</bim-panel>
      </dialog>`,
  );
  document.body.append(modal);
  updateTopicForm({ onCancel: () => modal.close(), onSubmit: () => modal.close() });

  // Detail panel for the clicked topic (information, comments, viewpoints, relations)
  const [topicPanel, updateTopicPanel] = BUI.Component.create<HTMLElement, { topic?: OBC.Topic }>(({ topic }) => {
    if (!topic) {
      return BUI.html`<bim-label class="savora-muted">Click a topic to see its details.</bim-label>`;
    }
    const [information] = BUIC.sections.topicInformation({ components, topic });
    const [comments] = BUIC.sections.topicComments({ topic });
    const [vps] = BUIC.sections.topicViewpoints({ components, topic, world });
    const [relations] = BUIC.sections.topicRelations({ components, topic });
    return BUI.html`
      <div style="display:flex; flex-direction:column; gap:0.5rem;">
        <bim-label style="font-weight:600">${topic.title}</bim-label>
        ${information}
        <bim-label style="font-weight:600">Comments</bim-label>
        ${comments}
        <bim-label style="font-weight:600">Viewpoints</bim-label>
        ${vps}
        <bim-label style="font-weight:600">Related topics</bim-label>
        ${relations}
      </div>`;
  }, {});
  topics.list.onItemUpdated.add(() => updateTopicPanel());

  topicsList.addEventListener('rowcreated', (event: Event) => {
    const { row } = (event as CustomEvent<BUI.RowCreatedEventDetail<{ Guid: string }>>).detail;
    row.style.cursor = 'pointer';
    row.addEventListener('click', () => {
      const topic = row.data.Guid ? topics.list.get(row.data.Guid) : undefined;
      if (topic) updateTopicPanel({ topic });
    });
  });

  const exportBcf = async () => {
    const selected = [...topicsList.selection]
      .map(({ Guid }) => (typeof Guid === 'string' ? topics.list.get(Guid) : undefined))
      .filter((t): t is OBC.Topic => Boolean(t));
    const list = selected.length ? selected : [...topics.list.values()];
    if (!list.length) return;
    downloadBlob(await topics.export(list), 'savora-topics.bcf');
  };

  const importBcf = async () => {
    const [file] = await pickFiles('.bcf,.bcfzip', false);
    if (!file) return;
    await topics.load(new Uint8Array(await file.arrayBuffer()));
  };

  return BUI.Component.create<BUI.Panel>(() => {
    const onSearch = (e: Event) => {
      topicsList.queryString = (e.target as BUI.TextInput).value;
    };
    const onAuthor = (e: Event) => {
      const value = (e.target as BUI.TextInput).value.trim();
      if (!value) return;
      localStorage.setItem(AUTHOR_KEY, value);
      topics.config.author = value;
    };
    return BUI.html`
      <bim-panel>
        <bim-panel-section label="BCF topics" icon="mdi:message-alert-outline">
          <div style="display:flex; gap:0.375rem; flex-wrap:wrap;">
            <bim-button label="New topic" icon="mdi:plus" @click=${() => modal.showModal()}></bim-button>
            <bim-button label="Import BCF" icon="mdi:folder-open-outline" @click=${importBcf}></bim-button>
            <bim-button label="Export BCF" icon="mdi:download" @click=${exportBcf}></bim-button>
          </div>
          <bim-text-input @input=${onSearch} placeholder="Search topics…" debounce="150"></bim-text-input>
          ${topicsList}
        </bim-panel-section>
        <bim-panel-section label="Statistics" icon="mdi:chart-pie" collapsed>
          <div style="height: 14rem">${topicsChart}</div>
          ${topicsLegend}
        </bim-panel-section>
        <bim-panel-section label="Topic" icon="mdi:card-text-outline">
          ${topicPanel}
        </bim-panel-section>
        <bim-panel-section label="Settings" icon="mdi:account-cog-outline" collapsed>
          <bim-text-input label="Author e-mail" value=${topics.config.author} @change=${onAuthor}></bim-text-input>
        </bim-panel-section>
      </bim-panel>`;
  });
}
