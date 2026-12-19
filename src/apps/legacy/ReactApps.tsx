/**
 * Host for the Savora sub-apps that are written in React/MUI (copied from 1.x):
 * Model Filter, QTO, IDS Creator, AI Chat and AI settings. They float above
 * the That Open layout and are opened from the header.
 */
import React, { Suspense, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { appBus, type FloatingApp } from '../../core/appBus';
import type { ViewerApi } from '../../core/viewerTypes';
import type { SelectionCommand } from '../ai/ChatWindow';

const ModelFilterPanel = React.lazy(() => import('../filter/ModelFilterPanel'));
const QtoPanel = React.lazy(() => import('../qto/QtoPanel').then((m) => ({ default: m.QtoPanel })));
const IdsCreatorPanel = React.lazy(() => import('../ids/IdsCreatorPanel'));
const ChatWindow = React.lazy(() => import('../ai/ChatWindow'));
const AiSettingsDialog = React.lazy(() => import('../ai/AiSettingsDialog'));

const theme = createTheme({
  palette: { primary: { main: '#1976d2' }, secondary: { main: '#f07d1a' } },
  shape: { borderRadius: 10 },
});

interface Props {
  viewerApi: ViewerApi;
  getModelDataForAI: (question?: string) => Promise<string>;
  onRequestSelection: (command: SelectionCommand) => void;
}

let version = 0;
const subscribe = (cb: () => void) =>
  appBus.subscribe(() => {
    version += 1;
    cb();
  });
const getSnapshot = () => version;

const ReactApps: React.FC<Props> = ({ viewerApi, getModelDataForAI, onRequestSelection }) => {
  useSyncExternalStore(subscribe, getSnapshot);
  const open = (app: FloatingApp) => appBus.isOpen(app);
  const close = (app: FloatingApp) => () => appBus.toggle(app, false);

  return (
    <ThemeProvider theme={theme}>
      <Suspense fallback={null}>
        {open('filter') && <ModelFilterPanel open onClose={close('filter')} viewerApi={viewerApi} />}
        {open('qto') && <QtoPanel isOpen onClose={close('qto')} viewerApi={viewerApi} />}
        {open('idsCreator') && (
          <IdsCreatorPanel
            isOpen
            onClose={close('idsCreator')}
            viewerApi={viewerApi}
            selectedItemData={appBus.selectedItemData as Record<string, any> | null}
            onValidate={(xml) => appBus.validateIds?.(xml, 'IDS Creator')}
          />
        )}
        {open('chat') && (
          <ChatWindow
            isOpen
            onOpen={() => appBus.toggle('chat', true)}
            onClose={close('chat')}
            expandSignal={0}
            getModelDataForAI={getModelDataForAI}
            onRequestSelection={onRequestSelection}
            onOpenSettings={() => appBus.toggle('settings', true)}
            configVersion={appBus.aiConfigVersion}
          />
        )}
        {open('settings') && <AiSettingsDialog open onClose={close('settings')} />}
      </Suspense>
    </ThemeProvider>
  );
};

export function mountReactApps(props: Props) {
  const host = document.createElement('div');
  host.id = 'savora-react-root';
  document.body.append(host);
  createRoot(host).render(<ReactApps {...props} />);
}
