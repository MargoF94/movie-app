<script lang="ts">
  import { untrack } from 'svelte';
  import { editIds, moviesLabel, setSeries, tally, type BulkKind, type IdField } from '../lib/bulk';
  import { GENRES } from '../lib/genres';
  import { editLists, hasMovie, newList, type ListEdit } from '../lib/lists';
  import { library } from '../lib/store.svelte';
  import { sync } from '../lib/sync.svelte';
  import { toasts } from '../lib/toast.svelte';
  import type { Movie, MovieCollection, MovieList } from '../lib/types';
  import { collator, newId, normalize, nowIso } from '../lib/util';
  import Icon from './Icon.svelte';
  import Modal from './Modal.svelte';

  // Changes the selected movies together. Tags, genres and lists: each shows whether all, some or
  // none of them have it; tick to add it to all, untick to take it off all, or leave the dash to
  // keep them as they are. Series: one choice for all of them. Saved in one go, with Undo in the
  // message. A movie's page opens it for lists, with just that movie.
  let { kind, ids, onclose }: { kind: BulkKind | null; ids: string[]; onclose: () => void } = $props();

  type Tri = 'all' | 'some' | 'none';
  interface Row {
    /** The genre's, tag's or list's id; for one typed here, "new:" and its name. */
    key: string;
    name: string;
    /** Saved already (a usual genre or a typed name is created on Save). */
    existing: boolean;
    count: number;
    start: Tri;
    now: Tri;
  }

  const uid = $props.id();
  const movies = $derived(ids.map((id) => library.movie(id)).filter((m): m is Movie => !!m));
  const total = $derived(movies.length);
  const noun = $derived(kind === 'genres' ? 'genre' : kind === 'lists' ? 'list' : 'tag');
  /** "3 movies", or the title when there's one. */
  const which = $derived(total === 1 && movies[0] ? `“${movies[0].title}”` : moviesLabel(total));
  const title = $derived(
    kind === 'series'
      ? `Series for ${moviesLabel(total)}`
      : kind === 'genres'
        ? `Genres for ${moviesLabel(total)}`
        : kind === 'lists'
          ? `Lists for ${which}`
          : `Tags for ${moviesLabel(total)}`,
  );

  let rows = $state<Row[]>([]);
  let draft = $state('');
  let choice = $state('');
  let initial = $state('');
  let newName = $state('');
  let saving = $state(false);

  // Filled each time the sheet opens, from the movies as they are then.
  $effect(() => {
    const k = kind;
    if (k) untrack(() => setup(k));
  });

  function setup(k: BulkKind) {
    draft = '';
    newName = '';
    saving = false;
    if (k === 'series') {
      const states = new Set(movies.map((m) => seriesOf(m) ?? 'none'));
      initial = states.size === 1 ? [...states][0] : 'keep';
      choice = initial;
      return;
    }
    if (k === 'lists') {
      rows = library.lists
        .map((l) => {
          const count = movies.filter((m) => hasMovie(l, m.id)).length;
          const start: Tri = count === 0 ? 'none' : count === movies.length ? 'all' : 'some';
          return { key: l.id, name: l.name, existing: true, count, start, now: start };
        })
        .sort((a, b) => b.count - a.count || collator.compare(a.name, b.name));
      return;
    }
    const field: IdField = k === 'tags' ? 'tagIds' : 'genreIds';
    const counts = tally(movies, (m) => m[field] ?? []);
    const have = library.named(k).map((r) => ({ key: r.id, name: r.name, existing: true }));
    const usual =
      k === 'genres'
        ? GENRES.filter((g) => !library.genresById.has(g.id) && !library.findNamed('genres', g.name)).map((g) => ({
            key: g.id,
            name: g.name,
            existing: false,
          }))
        : [];
    rows = [...have, ...usual]
      .map((r) => {
        const count = counts.get(r.key) ?? 0;
        const start: Tri = count === 0 ? 'none' : count === movies.length ? 'all' : 'some';
        return { ...r, count, start, now: start };
      })
      .sort((a, b) => b.count - a.count || collator.compare(a.name, b.name));
  }

  /** Some → all → none → some; all ↔ none. */
  function cycle(r: Row) {
    if (r.now === 'some') r.now = 'all';
    else if (r.now === 'all') r.now = 'none';
    else r.now = r.start === 'some' ? 'some' : 'all';
  }

  function addDraft() {
    const name = draft.trim().replace(/\s+/g, ' ');
    if (!name) return;
    const row = rows.find((r) => normalize(r.name) === normalize(name));
    if (row) row.now = 'all';
    else rows.unshift({ key: `new:${normalize(name)}`, name, existing: false, count: 0, start: 'none', now: 'all' });
    draft = '';
  }

  const changed = $derived(rows.filter((r) => r.now !== r.start));
  const canSave = $derived(
    !saving &&
      (kind === 'series' ? choice !== initial && choice !== 'keep' && (choice !== 'new' || !!newName.trim()) : !!changed.length || !!draft.trim()),
  );

  /** The movies as they are now (sync may have changed them while the sheet was open). */
  const fresh = () => ids.map((id) => library.movie(id)).filter((m): m is Movie => !!m);

  function seriesOf(m: Movie): string | undefined {
    return m.collectionId && library.collectionsById.has(m.collectionId) ? m.collectionId : undefined;
  }

  const seriesRows = $derived.by(() => {
    if (kind !== 'series') return [];
    const counts = tally(movies, (m) => {
      const s = seriesOf(m);
      return s ? [s] : [];
    });
    return [...library.collectionsById.values()]
      .map((c) => ({ id: c.id, name: c.name, count: counts.get(c.id) ?? 0 }))
      .sort((a, b) => b.count - a.count || collator.compare(a.name, b.name));
  });
  const outside = $derived(movies.filter((m) => !seriesOf(m)).length);

  function showDone(text: string, undo: () => Promise<void>) {
    toasts.show(text, 'info', undefined, {
      label: 'Undo',
      run: () => void undo().then(() => toasts.show('Undone.')),
    });
  }

  async function saveNames(k: 'tags' | 'genres') {
    addDraft();
    const field: IdField = k === 'tags' ? 'tagIds' : 'genreIds';
    const created: string[] = [];
    const add: { id: string; name: string }[] = [];
    for (const r of rows.filter((x) => x.now === 'all' && x.start !== 'all')) {
      if (r.existing) {
        add.push({ id: r.key, name: r.name });
        continue;
      }
      const had = library.findNamed(k, r.name);
      const id = had?.id ?? (await library.ensureNamed(k, r.name, r.key.startsWith('new:') ? undefined : r.key));
      if (!had) created.push(id);
      add.push({ id, name: had?.name ?? r.name });
    }
    const remove = rows.filter((r) => r.existing && r.now === 'none' && r.start !== 'none').map((r) => ({ id: r.key, name: r.name }));
    const change = editIds(
      fresh(),
      field,
      add.map((a) => a.id),
      remove.map((r) => r.id),
    );
    if (!change.records.length) {
      toasts.show('Nothing to change: they were like that already.');
      return;
    }
    await library.put('movies', change.records);
    const n = moviesLabel(change.records.length);
    const text =
      add.length === 1 && !remove.length
        ? `Added the ${noun} “${add[0].name}” to ${n}.`
        : remove.length === 1 && !add.length
          ? `Took the ${noun} “${remove[0].name}” off ${n}.`
          : `Changed the ${k} of ${n}.`;
    showDone(text, async () => {
      await library.put('movies', change.undo((id) => library.movie(id)));
      // A tag or genre made by this change goes again, unless something uses it by now.
      const unused = library.data[k].filter((r) => created.includes(r.id) && !r.deleted && library.usageCount(k, r.id) === 0);
      if (unused.length) await library.remove(k, unused);
    });
  }

  async function saveLists() {
    addDraft();
    // A list is one record: just after opening the app, get another device's newer changes to it first.
    if (!sync.settled) await sync.fresh();
    const ids = fresh().map((m) => m.id);
    const created: MovieList[] = [];
    const edits: ListEdit[] = [];
    for (const r of changed) {
      const list = r.existing ? library.list(r.key) : undefined;
      if (!r.existing) created.push(newList(r.name, {}, ids));
      else if (list && r.now === 'all') edits.push({ list, add: ids });
      else if (list && r.now === 'none') edits.push({ list, remove: ids });
    }
    const change = editLists(edits);
    if (!change.records.length && !created.length) {
      toasts.show(total === 1 ? 'Nothing to change: it was like that already.' : 'Nothing to change: they were like that already.');
      return;
    }
    if (created.length) await library.put('lists', created);
    const undoEdits = await library.changeLists(change);
    const added = [...created, ...edits.filter((e) => e.add).map((e) => e.list)];
    const removed = edits.filter((e) => e.remove).map((e) => e.list);
    const text =
      added.length === 1 && !removed.length
        ? `Added ${which} to “${added[0].name}”.`
        : removed.length === 1 && !added.length
          ? `Took ${which} off “${removed[0].name}”.`
          : `Changed the lists of ${which}.`;
    showDone(text, async () => {
      await undoEdits();
      // A list made by this change goes again, unless something else was put on it by now.
      const unchanged = created
        .map((c) => library.list(c.id))
        .filter((l): l is MovieList => !!l && l.entries.every((e) => ids.includes(e.movieId)));
      if (unchanged.length) await library.remove('lists', unchanged);
    });
  }

  async function saveSeries() {
    let id: string | undefined;
    let name = '';
    let created: MovieCollection | undefined;
    if (choice === 'new') {
      name = newName.trim().replace(/\s+/g, ' ');
      const found = [...library.collectionsById.values()].find((c) => normalize(c.name) === normalize(name));
      if (found) {
        id = found.id;
        name = found.name;
      } else {
        const now = nowIso();
        created = { id: newId(), createdAt: now, updatedAt: now, name };
        await library.put('collections', [created]);
        id = created.id;
      }
    } else if (choice !== 'none') {
      id = choice;
      name = library.collectionsById.get(choice)?.name ?? '';
    }
    const change = setSeries(fresh(), id);
    if (!change.records.length) {
      toasts.show('Nothing to change: they were like that already.');
      return;
    }
    await library.put('movies', change.records);
    const n = moviesLabel(change.records.length);
    showDone(id ? `Put ${n} in the series “${name}”.` : `Took ${n} out of their series.`, async () => {
      await library.put('movies', change.undo((x) => library.movie(x)));
      if (created && !library.movies.some((m) => m.collectionId === created.id)) await library.remove('collections', [created]);
    });
  }

  async function save() {
    if (!kind || !canSave) return;
    saving = true;
    try {
      if (kind === 'series') await saveSeries();
      else if (kind === 'lists') await saveLists();
      else await saveNames(kind);
      onclose();
    } catch (e) {
      toasts.show(`Couldn’t save: ${e instanceof Error ? e.message : String(e)}`, 'error');
    } finally {
      saving = false;
    }
  }

  const triLabel = (r: Row) =>
    r.now === 'all' ? 'all of them' : r.now === 'none' ? 'none of them' : `${r.count} of ${total}, kept as they are`;
</script>

<Modal open={kind !== null} {title} {onclose}>
  {#if kind === 'series'}
    <fieldset class="flat">
      <legend class="small muted">Choose a series for all of them. A movie that moves to another series loses its number in the old one.</legend>
      <ul class="options">
        {#if initial === 'keep'}
          <li>
            <label class="option">
              <input type="radio" name="{uid}-series" value="keep" bind:group={choice} />
              <span>Keep as they are</span>
              <span class="small muted">mixed</span>
            </label>
          </li>
        {/if}
        {#each seriesRows as s (s.id)}
          <li>
            <label class="option">
              <input type="radio" name="{uid}-series" value={s.id} bind:group={choice} />
              <span>{s.name}</span>
              {#if s.count}<span class="small muted">{s.count} of {total}</span>{/if}
            </label>
          </li>
        {/each}
        <li>
          <label class="option">
            <input type="radio" name="{uid}-series" value="none" bind:group={choice} />
            <span>Not in a series</span>
            {#if outside}<span class="small muted">{outside} of {total}</span>{/if}
          </label>
        </li>
        <li>
          <label class="option">
            <input type="radio" name="{uid}-series" value="new" bind:group={choice} />
            <span>New series…</span>
          </label>
        </li>
      </ul>
    </fieldset>
    {#if choice === 'new'}
      <label class="field">
        <span>Name of the new series</span>
        <!-- svelte-ignore a11y_autofocus -->
        <input bind:value={newName} maxlength="200" autocomplete="off" autofocus placeholder="Such as Before trilogy" />
      </label>
    {/if}
  {:else if kind}
    {#if kind === 'lists' && total === 1}
      <p class="small muted flat">Tick a list to add it there (at the end), untick to take it off.</p>
    {:else if kind === 'lists'}
      <p class="small muted flat">Tick to add all of them (at the end), untick to take all of them off. A dash means some are on it: leave it to keep them as they are.</p>
    {:else}
      <p class="small muted flat">Tick to add to all of them, untick to take off all of them. A dash means some have it: leave it to keep them as they are.</p>
    {/if}
    <form
      class="add"
      onsubmit={(e) => {
        e.preventDefault();
        addDraft();
      }}
    >
      <label class="field">
        <span>New {noun}</span>
        <input
          bind:value={draft}
          maxlength={kind === 'lists' ? 200 : 80}
          autocomplete="off"
          placeholder={kind === 'tags' ? 'Such as rainy day' : kind === 'lists' ? 'Such as Best of 2026' : 'Such as Musical'}
        />
      </label>
      <button type="submit" class="btn" disabled={!draft.trim()}>Add</button>
    </form>
    {#if rows.length}
      <ul class="options" aria-label={kind === 'tags' ? 'Tags' : kind === 'lists' ? 'Lists' : 'Genres'}>
        {#each rows as r (r.key)}
          <li>
            <button
              type="button"
              class="option"
              role="checkbox"
              aria-checked={r.now === 'all' ? 'true' : r.now === 'some' ? 'mixed' : 'false'}
              aria-label={total === 1 ? r.name : `${r.name}: ${triLabel(r)}`}
              onclick={() => cycle(r)}
            >
              <span class="box" class:on={r.now !== 'none'} aria-hidden="true">
                {#if r.now === 'all'}<Icon name="check" size={14} />{:else if r.now === 'some'}<Icon name="minus" size={14} />{/if}
              </span>
              <span class="name">{r.name}</span>
              {#if r.now === 'some'}<span class="small muted">{r.count} of {total}</span>{:else if r.now !== r.start}<span class="small muted">{r.now === 'all' ? (r.existing || kind !== 'lists' ? 'adding' : 'new list') : 'taking off'}</span>{/if}
            </button>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="muted">No {kind} yet: type one above.</p>
    {/if}
  {/if}
  {#snippet footer()}
    <button type="button" class="btn ghost" onclick={onclose}>Cancel</button>
    <button type="button" class="btn primary" onclick={save} disabled={!canSave}>Save</button>
  {/snippet}
</Modal>

<style>
  .flat {
    margin: 0 0 0.6rem;
    border: none;
    padding: 0;
  }

  fieldset legend {
    margin-bottom: 0.4rem;
    padding: 0;
  }

  .add {
    display: flex;
    gap: 0.5rem;
    align-items: flex-end;
    margin-bottom: 0.6rem;
  }

  .add .field {
    flex: 1;
    margin: 0;
  }

  .options {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .option {
    display: flex;
    align-items: center;
    gap: 0.7rem;
    width: 100%;
    min-height: 48px;
    padding: 0 0.2rem;
    border: none;
    border-bottom: 1px solid var(--border);
    background: none;
    color: var(--text);
    font: inherit;
    text-align: left;
    cursor: pointer;
  }

  .option > span:nth-of-type(1),
  .option .name {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .option input {
    width: 1.25rem;
    height: 1.25rem;
    margin: 0;
    accent-color: var(--accent);
    flex: none;
  }

  .box {
    flex: none !important;
    display: inline-grid;
    place-items: center;
    width: 1.35rem;
    height: 1.35rem;
    border: 1.5px solid var(--field-border);
    border-radius: 5px;
  }

  .box.on {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--on-accent, #1a1a1a);
  }
</style>
