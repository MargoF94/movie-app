<script lang="ts">
  import { library, type NamedCollection, type Undo } from '../lib/store.svelte';
  import { toasts } from '../lib/toast.svelte';
  import type { NamedRecord } from '../lib/types';
  import { plural } from '../lib/util';

  // Genres or tags: add, rename (renaming onto an existing name merges them), delete with Undo.
  let { collection, noun }: { collection: NamedCollection; noun: 'genre' | 'tag' } = $props();

  const records = $derived(library.named(collection));
  let adding = $state('');
  let editingId = $state<string | null>(null);
  let editName = $state('');
  let busy = $state(false);

  function undoToast(text: string, undo: Undo) {
    toasts.show(text, 'info', undefined, {
      label: 'Undo',
      run: () => void undo().then(() => toasts.show('Undone.')),
    });
  }

  async function add(e: Event) {
    e.preventDefault();
    const name = adding.trim();
    if (!name) return;
    if (library.findNamed(collection, name)) {
      toasts.show(`There’s already a ${noun} called “${name}”.`);
      return;
    }
    await library.ensureNamed(collection, name);
    adding = '';
    toasts.show(`Added the ${noun} “${name}”.`);
  }

  function startRename(r: NamedRecord) {
    editingId = r.id;
    editName = r.name;
  }

  async function saveRename(e: Event, r: NamedRecord) {
    e.preventDefault();
    const name = editName.trim();
    if (!name || name === r.name) {
      editingId = null;
      return;
    }
    busy = true;
    try {
      const other = library.findNamed(collection, name);
      if (other && other.id !== r.id) {
        const n = library.usageCount(collection, r.id);
        if (!confirm(`There’s already a ${noun} called “${other.name}”. Merge “${r.name}” into it? ${plural(n, 'movie')} will move to “${other.name}”.`)) return;
        undoToast(`Merged “${r.name}” into “${other.name}”.`, await library.mergeNamed(collection, r, other));
      } else {
        undoToast(`Renamed “${r.name}” to “${name}”.`, await library.renameNamed(collection, r, name));
      }
      editingId = null;
    } finally {
      busy = false;
    }
  }

  async function remove(r: NamedRecord) {
    const n = library.usageCount(collection, r.id);
    if (n && !confirm(`Delete the ${noun} “${r.name}”? It comes off ${plural(n, 'movie')}.`)) return;
    undoToast(`Deleted the ${noun} “${r.name}”.`, await library.deleteNamed(collection, r));
  }
</script>

<details>
  <summary>{noun === 'genre' ? 'Genres' : 'Tags'} ({records.length})</summary>
  <form class="add" onsubmit={add}>
    <label class="visually-hidden" for="new-{collection}">New {noun}</label>
    <input id="new-{collection}" bind:value={adding} placeholder="New {noun}" autocomplete="off" />
    <button class="btn" disabled={!adding.trim()}>Add</button>
  </form>
  {#if records.length === 0}
    <p class="small muted">No {noun}s yet. {noun === 'genre' ? 'Movies added from Wikidata bring their genres.' : 'Add tags here or on a movie.'}</p>
  {:else}
    <ul>
      {#each records as r (r.id)}
        <li>
          {#if editingId === r.id}
            <form class="edit" onsubmit={(e) => saveRename(e, r)}>
              <label class="visually-hidden" for="edit-{r.id}">New name for “{r.name}”</label>
              <!-- svelte-ignore a11y_autofocus -->
              <input id="edit-{r.id}" bind:value={editName} autofocus autocomplete="off" />
              <button class="btn small primary" disabled={busy}>Save</button>
              <button type="button" class="btn small ghost" onclick={() => (editingId = null)}>Cancel</button>
            </form>
          {:else}
            <span class="name">{r.name}</span>
            <span class="small muted count">{plural(library.usageCount(collection, r.id), 'movie')}</span>
            <button type="button" class="btn small ghost" onclick={() => startRename(r)} aria-label="Rename {r.name}">Rename</button>
            <button type="button" class="btn small ghost danger" onclick={() => remove(r)} aria-label="Delete {r.name}">Delete</button>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</details>

<style>
  .add,
  .edit {
    display: flex;
    gap: 0.5rem;
    align-items: center;
  }

  .add {
    margin: 0.25rem 0 0.75rem;
    max-width: 26rem;
  }

  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  li {
    display: flex;
    align-items: center;
    gap: 0.25rem 0.5rem;
    flex-wrap: wrap;
    border-top: 1px solid var(--border);
    padding: 0.15rem 0;
  }

  .name {
    font-weight: 500;
    margin-right: auto;
    overflow-wrap: anywhere;
  }

  .edit {
    flex: 1;
  }
</style>
