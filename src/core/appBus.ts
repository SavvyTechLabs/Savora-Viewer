/**
 * Tiny shared state between the That Open (Lit) shell and the React sub-apps.
 */
export type FloatingApp = 'filter' | 'qto' | 'idsCreator' | 'chat' | 'settings';

type Listener = () => void;

class AppBus {
  private open = new Set<FloatingApp>();
  private listeners = new Set<Listener>();
  /** Increments when AI settings change, so the chat can reload config. */
  aiConfigVersion = 0;
  /** Latest selected item data (used by the IDS Creator). */
  selectedItemData: Record<string, unknown> | null = null;
  /** Handlers registered by sub-apps. */
  validateIds: ((xml: string, name?: string) => void) | null = null;

  isOpen(app: FloatingApp) {
    return this.open.has(app);
  }

  toggle(app: FloatingApp, value = !this.open.has(app)) {
    if (value) this.open.add(app);
    else this.open.delete(app);
    this.emit();
  }

  subscribe(listener: Listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit() {
    for (const l of this.listeners) l();
  }
}

export const appBus = new AppBus();
