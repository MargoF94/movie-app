// Screen choices kept on this device only (the meta table, never synced): a phone and a
// computer can each have their own, such as posters on the phone and a list on the computer.
import { getMeta, setMeta } from './db';

export type LibraryView = 'grid' | 'list';

const VIEW_KEY = 'library-view';

class Prefs {
  libraryView = $state<LibraryView>('grid');

  /** Read once at start-up, before the first screen, so a chosen list doesn't flash as posters. */
  async load(): Promise<void> {
    try {
      const view = await getMeta<string>(VIEW_KEY);
      if (view === 'grid' || view === 'list') this.libraryView = view;
    } catch {
      // The database isn't readable (private browsing): the usual choices apply.
    }
  }

  async setLibraryView(view: LibraryView): Promise<void> {
    this.libraryView = view;
    try {
      await setMeta(VIEW_KEY, view);
    } catch {
      // Not saved: the choice lasts until the app closes.
    }
  }
}

export const prefs = new Prefs();
