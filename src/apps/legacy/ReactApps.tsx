/**
 * Host for the Savora sub-apps that are written in React/MUI (copied from 1.x):
 * Model Filter, QTO, and IDS Creator. They float above
 * the That Open layout and are opened from the header.
 */
import React, { Suspense, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { appBus, type FloatingApp } from '../../core/appBus';
import type { ViewerApi } from '../../core/viewerTypes';

const ModelFilterPanel = React.lazy(() => import('../filter/ModelFilterPanel'));
const QtoPanel = React.lazy(() => import('../qto/QtoPanel').then((m) => ({ default: m.QtoPanel })));
const IdsCreatorPanel = React.lazy(() => import('../ids/IdsCreatorPanel'));

// Same brand palette as the That Open theme (src/shell/theme.css)
const theme = createTheme({
  palette: {
    primary: { main: '#ef6b16', contrastText: '#ffffff' },
    secondary: { main: '#0b2a3c' },
    text: { primary: '#0b2a3c' },
  },
  shape: { borderRadius: 12 },
  typography: { fontFamily: "'Plus Jakarta Sans Variable', system-ui, sans-serif", button: { textTransform: 'none', fontWeight: 600 } },
  components: {
    MuiPaper: { styleOverrides: { root: { backgroundImage: 'none' }, elevation: { boxShadow: '0 2px 6px rgb(8 19 28 / 0.12), 0 18px 48px rgb(8 19 28 / 0.22)' } } },
    MuiButton: { defaultProps: { disableElevation: true } },
  },
});

interface Props {
  viewerApi: ViewerApi;
}

let version = 0;
const subscribe = (cb: () => void) =>
  appBus.subscribe(() => {
    version += 1;
    cb();
  });
const getSnapshot = () => version;

const ReactApps: React.FC<Props> = ({ viewerApi }) => {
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
