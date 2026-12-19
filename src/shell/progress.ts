/** Loading overlay shown in the viewport while IFC files are converted. */
export interface ProgressOverlay {
  element: HTMLElement;
  show(label: string): void;
  update(label: string, progress: number): void;
  error(message: string): void;
  hide(): void;
}

export function createProgressOverlay(): ProgressOverlay {
  const element = document.createElement('div');
  element.className = 'savora-progress';
  element.innerHTML = `<div class="label" style="font-weight:600"></div><div class="bar"><div></div></div><div class="pct savora-muted" style="margin-top:0.35rem"></div>`;
  const label = element.querySelector<HTMLElement>('.label')!;
  const bar = element.querySelector<HTMLElement>('.bar > div')!;
  const pct = element.querySelector<HTMLElement>('.pct')!;
  let timer: number | undefined;

  const set = (text: string, value: number | null) => {
    window.clearTimeout(timer);
    element.classList.add('visible');
    label.textContent = text;
    bar.parentElement!.style.display = value === null ? 'none' : '';
    bar.style.width = `${Math.round((value ?? 0) * 100)}%`;
    pct.textContent = value === null ? '' : `${((value ?? 0) * 100).toFixed(1)} %`;
  };

  return {
    element,
    show: (text) => set(text, 0),
    update: (text, value) => set(text, value > 1 ? value / 100 : value),
    error: (message) => {
      set(message, null);
      timer = window.setTimeout(() => element.classList.remove('visible'), 6000);
    },
    hide: () => element.classList.remove('visible'),
  };
}
