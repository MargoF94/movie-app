// Short notifications shown at the bottom of the screen.
export interface ToastAction {
  label: string;
  run: () => void;
}

export interface Toast {
  id: number;
  text: string;
  kind: 'info' | 'error';
  /** Buttons in the message, such as Add details and Undo. */
  actions: ToastAction[];
}

class Toasts {
  list = $state<Toast[]>([]);
  #next = 1;

  /** A message with a button (such as Undo) stays longer, so there's time to reach it. */
  show(text: string, kind: Toast['kind'] = 'info', ms?: number, action?: ToastAction | ToastAction[]) {
    const actions = action ? [action].flat() : [];
    ms ??= actions.length ? 8000 : kind === 'error' ? 6000 : 3500;
    const id = this.#next++;
    this.list = [...this.list, { id, text, kind, actions }];
    setTimeout(() => this.dismiss(id), ms);
  }

  dismiss(id: number) {
    this.list = this.list.filter((t) => t.id !== id);
  }
}

export const toasts = new Toasts();
