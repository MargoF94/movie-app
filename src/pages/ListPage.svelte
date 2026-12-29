<script lang="ts">
  import { onDestroy, tick } from 'svelte';
  import Icon from '../components/Icon.svelte';
  import Poster from '../components/Poster.svelte';
  import StarRating from '../components/StarRating.svelte';
  import { STATUS_ICON } from '../lib/constants';
  import { arrange, cleanName, editLists, moved, setNote } from '../lib/lists';
  import { renderMarkdown } from '../lib/markdown';
  import { router } from '../lib/router.svelte';
  import { isShow, yearsText } from '../lib/shows';
  import { library } from '../lib/store.svelte';
  import { sync } from '../lib/sync.svelte';
  import { toasts } from '../lib/toast.svelte';
  import type { ListEntry, Movie, MovieList } from '../lib/types';
  import { normalize, plural } from '../lib/util';
  import { statusLine } from '../lib/viewings';

  // One list (as Reading Log's ListPage). Reading it: its movies in order, with notes and, when
  // ranked, numbers. Edit list: drag a movie by its handle (or use the arrow keys on it), Move up
  // and Move down, a note on each row, take a movie off (with Undo), rename, describe, number
  // them, delete the list (asks first, then Undo). Every change saves straight away.
  let { id }: { id: string } = $props();

  const uid = $props.id();
  const list = $derived(library.list(id));
  const entries = $derived(list ? library.listEntries(list) : []);

  /** While dragging: the order on screen, saved when the movie is let go. */
  let dragOrder = $state<string[] | null>(null);
  const order = $derived(dragOrder ?? entries.map((e) => e.movieId));
  const rows = $derived(
    order
      .map((movieId) => ({ movie: library.movie(movieId), entry: entries.find((e) => e.movieId === movieId) }))
      .filter((r): r is { movie: Movie; entry: ListEntry } => !!r.movie && !!r.entry),
  );
  const watched = $derived(rows.filter((r) => library.status(r.movie.id) === 'watched').length);

  let editing = $state(false);
  let preparing = $state(false);
  /** Read out after a move (a live region). */
  let announce = $state('');
  let heading: HTMLHeadingElement | undefined = $state();
  let ul: HTMLUListElement | undefined = $state();

  const directors = (m: Movie) =>
    (m.directorIds ?? [])
      .map((pid) => library.peopleById.get(pid)?.name)
      .filter(Boolean)
      .join(', ');
  const meta = (m: Movie) => [isShow(m) ? 'TV show' : '', yearsText(m), directors(m)].filter(Boolean).join(' · ');

  /** The list as it is now (sync may have changed it since the page was drawn). */
  const current = (): MovieList | undefined => library.list(id);

  function failed(e: unknown) {
    toasts.show(`Couldn’t save: ${e instanceof Error ? e.message : String(e)}`, 'error');
  }

  async function startEditing() {
    // Just after opening the app, another device's newer changes to this list may be on their way.
    if (!sync.settled) {
      preparing = true;
      await sync.fresh();
      preparing = false;
    }
    editing = true;
  }

  async function stopEditing() {
    // A note or name being typed is saved by its change event, which comes first on blur.
    (document.activeElement as HTMLElement | null)?.blur?.();
    await tick();
    editing = false;
  }

  // ---- name, description, ranking ----

  async function saveName(input: HTMLInputElement) {
    const l = current();
    if (!l) return;
    const name = cleanName(input.value);
    if (!name) {
      input.value = l.name;
      toasts.show(`A list needs a name, so it stays “${l.name}”.`);
      return;
    }
    if (name === l.name) return;
    const twin = library.lists.find((x) => x.id !== l.id && normalize(x.name) === normalize(name));
    if (twin) {
      input.value = l.name;
      toasts.show(`You already have a list called “${twin.name}”, so this one stays “${l.name}”.`);
      return;
    }
    try {
      await library.saveList({ ...l, name });
      toasts.show(`Renamed the list “${name}”.`);
    } catch (e) {
      failed(e);
    }
  }

  async function saveDescription(value: string) {
    const l = current();
    if (!l) return;
    const text = value.trim();
    if (text === (l.description ?? '')) return;
    const next: MovieList = { ...l, description: text };
    if (!text) delete next.description;
    try {
      await library.saveList(next);
      toasts.show(text ? 'Saved the description.' : 'Took the description away.');
    } catch (e) {
      failed(e);
    }
  }

  async function saveRanked(on: boolean) {
    const l = current();
    if (!l) return;
    const next: MovieList = { ...l, ranked: on };
    if (!on) delete next.ranked;
    try {
      await library.saveList(next);
      toasts.show(on ? 'Numbered the movies.' : 'Took the numbers away.');
    } catch (e) {
      failed(e);
    }
  }

  // ---- order ----

  async function saveOrder(next: string[]) {
    const l = current();
    if (l) await library.saveList(arrange(l, next));
  }

  function told(movieId: string, next: string[]) {
    const title = library.movie(movieId)?.title ?? '';
    announce = `“${title}” is now ${next.indexOf(movieId) + 1} of ${next.length}.`;
  }

  /** Moves a movie `step` places (−1 up, +1 down), keeping the focus on the control used. */
  async function move(movieId: string, step: number, control: 'up' | 'down' | 'handle') {
    const next = moved(order, movieId, step);
    if (!next) return;
    try {
      await saveOrder(next);
    } catch (e) {
      failed(e);
      return;
    }
    told(movieId, next);
    await tick();
    const row = ul?.querySelector<HTMLElement>(`li[data-id="${CSS.escape(movieId)}"]`);
    let target = row?.querySelector<HTMLButtonElement>(`[data-tool="${control}"]`);
    if (target?.disabled) target = row?.querySelector<HTMLButtonElement>(`[data-tool="${control === 'up' ? 'down' : 'up'}"]`);
    target?.focus();
  }

  function handleKey(e: KeyboardEvent, movieId: string) {
    const at = order.indexOf(movieId);
    const step =
      e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : e.key === 'Home' ? -at : e.key === 'End' ? order.length - 1 - at : 0;
    if (!step) return;
    e.preventDefault();
    void move(movieId, step, 'handle');
  }

  // ---- dragging, by the handle (pointer events: a finger, a mouse or a pen) ----
  // The page follows the pointer, not the handle: the row (and its handle) moves while dragging,
  // which could otherwise lose the pointer.

  let dragging = $state<string | null>(null);
  let pointerId = -1;
  let pointerY = 0;
  let frame = 0;

  function dragStart(e: PointerEvent, movieId: string) {
    if (e.button !== 0 || dragging) return;
    e.preventDefault();
    dragging = movieId;
    dragOrder = [...order];
    pointerId = e.pointerId;
    pointerY = e.clientY;
    addEventListener('pointermove', dragMove);
    addEventListener('pointerup', dragEnd);
    addEventListener('pointercancel', dragEnd);
    frame = requestAnimationFrame(scrollNearEdges);
  }

  function stopFollowing() {
    removeEventListener('pointermove', dragMove);
    removeEventListener('pointerup', dragEnd);
    removeEventListener('pointercancel', dragEnd);
    cancelAnimationFrame(frame);
  }
  onDestroy(stopFollowing);

  function dragMove(e: PointerEvent) {
    if (!dragging || e.pointerId !== pointerId) return;
    pointerY = e.clientY;
    place();
  }

  /** Puts the dragged movie among the others, by where the pointer is. */
  function place() {
    if (!dragging || !dragOrder || !ul) return;
    const others = [...ul.querySelectorAll<HTMLElement>(':scope > li[data-id]')].filter((li) => li.dataset.id !== dragging);
    const to = others.filter((li) => {
      const r = li.getBoundingClientRect();
      return r.top + r.height / 2 < pointerY;
    }).length;
    const next = others.map((li) => li.dataset.id!);
    next.splice(to, 0, dragging);
    if (next.join('\n') !== dragOrder.join('\n')) dragOrder = next;
  }

  /** Scrolls the page while a movie is held near the top or bottom of the screen. */
  function scrollNearEdges() {
    if (!dragging) return;
    const bottomBar = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 0;
    const top = 90;
    const bottom = innerHeight - bottomBar - 70;
    const dy = pointerY < top ? -Math.min(16, (top - pointerY) / 4 + 2) : pointerY > bottom ? Math.min(16, (pointerY - bottom) / 4 + 2) : 0;
    if (dy) {
      scrollBy(0, dy);
      place();
    }
    frame = requestAnimationFrame(scrollNearEdges);
  }

  async function dragEnd(e: PointerEvent) {
    if (!dragging || e.pointerId !== pointerId) return;
    stopFollowing();
    const movieId = dragging;
    const next = dragOrder;
    dragging = null;
    const changed = !!next && next.join('\n') !== entries.map((e) => e.movieId).join('\n');
    try {
      if (changed) await saveOrder(next!);
    } catch (e) {
      failed(e);
    }
    dragOrder = null;
    if (changed) told(movieId, next!);
  }

  // ---- notes and removing ----

  async function saveNote(movieId: string, input: HTMLInputElement) {
    const l = current();
    if (!l) return;
    const before = l.entries.find((e) => e.movieId === movieId)?.note ?? '';
    const text = input.value.trim();
    if (text === before) return;
    try {
      await library.saveList(setNote(l, movieId, text));
    } catch (e) {
      failed(e);
      return;
    }
    const title = library.movie(movieId)?.title ?? '';
    if (text) toasts.show(`Saved the note for “${title}”.`);
    else
      toasts.show(`Took the note off “${title}”.`, 'info', undefined, {
        label: 'Undo',
        run: () => {
          const now = current();
          if (now) void library.saveList(setNote(now, movieId, before)).then(() => toasts.show('Undone.'));
        },
      });
  }

  async function removeMovie(m: Movie) {
    const l = current();
    if (!l) return;
    const at = order.indexOf(m.id);
    let undo: () => Promise<void>;
    try {
      undo = await library.changeLists(editLists([{ list: l, remove: [m.id] }]));
    } catch (e) {
      failed(e);
      return;
    }
    toasts.show(`Took “${m.title}” off “${l.name}”.`, 'info', undefined, {
      label: 'Undo',
      run: () => void undo().then(() => toasts.show('Undone.')),
    });
    await tick();
    // The focus goes to the next movie's button, so taking several off is quick.
    const nextId = order[at] ?? order[at - 1];
    const target = nextId ? ul?.querySelector<HTMLElement>(`li[data-id="${CSS.escape(nextId)}"] [data-tool="remove"]`) : heading;
    target?.focus();
  }

  async function removeList() {
    const l = current();
    if (!l) return;
    if (!confirm(`Delete the list “${l.name}”? ${entries.length ? 'The movies on it stay in your library.' : ''}`.trim())) return;
    let undo: () => Promise<void>;
    try {
      undo = await library.deleteList(l);
    } catch (e) {
      failed(e);
      return;
    }
    router.go('/lists');
    toasts.show(`Deleted the list “${l.name}”.`, 'info', undefined, {
      label: 'Undo',
      run: () =>
        void undo().then(() => {
          router.go(`/list/${l.id}`);
          toasts.show('Undone.');
        }),
    });
  }
</script>

{#if !list}
  <h1>List not found</h1>
  <p class="muted">It may have been deleted, or not have reached this device yet.</p>
  <p><a class="btn" href="#/lists"><Icon name="list" size={18} /> All lists</a></p>
{:else}
  <p class="flat back"><a class="btn ghost small" href="#/lists"><Icon name="back" size={18} /> Lists</a></p>

  <div class="head">
    <h1 tabindex="-1" bind:this={heading}>{list.name}</h1>
    {#if editing}
      <button type="button" class="btn small primary" onclick={stopEditing}>Done</button>
    {:else}
      <button type="button" class="btn small" onclick={startEditing} disabled={preparing}>
        <Icon name="edit" size={16} />
        {preparing ? 'Getting the latest…' : 'Edit list'}
      </button>
    {/if}
  </div>

  <p class="small muted flat">
    {plural(rows.length, 'movie')}{rows.length ? ` · ${watched} watched` : ''}{list.ranked ? ' · ranked' : ''}
  </p>

  {#if editing}
    <div class="card stack about-edit">
      <label class="field">
        <span>Name</span>
        <input value={list.name} maxlength="200" autocomplete="off" onchange={(e) => saveName(e.currentTarget)} />
      </label>
      <label class="field">
        <span>Description <span class="muted">(optional, Markdown works)</span></span>
        <textarea rows="3" value={list.description ?? ''} onchange={(e) => saveDescription(e.currentTarget.value)}></textarea>
      </label>
      <label class="check">
        <input type="checkbox" checked={!!list.ranked} onchange={(e) => saveRanked(e.currentTarget.checked)} />
        <span>Number the movies, as a ranking</span>
      </label>
    </div>
  {:else if list.description}
    <!-- eslint-disable-next-line svelte/no-at-html-tags -- cleaned by DOMPurify -->
    <div class="prose desc">{@html renderMarkdown(list.description)}</div>
  {/if}

  <p class="visually-hidden" role="status" aria-live="polite">{announce}</p>
  <p class="visually-hidden" id="{uid}-drag">Drag it to move it, or use the up and down arrow keys.</p>

  {#if !rows.length}
    <div class="card empty">
      <p class="icon"><Icon name="film" size={32} /></p>
      <p>No movies on this list yet. Add one from its page (Lists, then Add to a list), or select several in the Library and choose Lists.</p>
      <p><a class="btn" href="#/library">Go to the Library</a></p>
    </div>
  {:else if editing}
    <ul class="entries editing" class:dragging={!!dragging} bind:this={ul} aria-label="Movies on this list">
      {#each rows as { movie: m, entry }, i (m.id)}
        <li data-id={m.id} class:active={dragging === m.id}>
          <div class="line1">
            <button
              type="button"
              class="handle"
              data-tool="handle"
              aria-label="Move “{m.title}”"
              aria-describedby="{uid}-drag"
              onpointerdown={(e) => dragStart(e, m.id)}
              onkeydown={(e) => handleKey(e, m.id)}
            >
              <Icon name="grip" size={20} />
            </button>
            {#if list.ranked}<span class="num" aria-hidden="true">{i + 1}</span>{/if}
            <Poster movie={m} width="40px" />
            <span class="text">
              <strong>{#if list.ranked}<span class="visually-hidden">{i + 1}. </span>{/if}{m.title}</strong>
              {#if meta(m)}<span class="small muted">{meta(m)}</span>{/if}
            </span>
          </div>
          <div class="line2">
            <input
              class="note"
              value={entry.note ?? ''}
              maxlength="500"
              autocomplete="off"
              placeholder="Add a note…"
              aria-label="Note for “{m.title}”"
              onchange={(e) => saveNote(m.id, e.currentTarget)}
              onkeydown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
              }}
            />
            <button type="button" class="btn icon ghost" data-tool="up" aria-label="Move “{m.title}” up" disabled={i === 0} onclick={() => move(m.id, -1, 'up')}>
              <Icon name="up" size={20} />
            </button>
            <button
              type="button"
              class="btn icon ghost"
              data-tool="down"
              aria-label="Move “{m.title}” down"
              disabled={i === rows.length - 1}
              onclick={() => move(m.id, 1, 'down')}
            >
              <Icon name="chevron" size={20} />
            </button>
            <button type="button" class="btn icon ghost" data-tool="remove" aria-label="Take “{m.title}” off the list" onclick={() => removeMovie(m)}>
              <Icon name="close" size={20} />
            </button>
          </div>
        </li>
      {/each}
    </ul>
  {:else}
    <ul class="entries" aria-label="Movies on this list">
      {#each rows as { movie: m, entry }, i (m.id)}
        {@const st = library.status(m.id)}
        <li>
          <a href="#/movie/{m.id}" class="row-link">
            {#if list.ranked}<span class="num" aria-hidden="true">{i + 1}</span>{/if}
            <Poster movie={m} width="54px" />
            <span class="text">
              <strong>{#if list.ranked}<span class="visually-hidden">{i + 1}. </span>{/if}{m.title}</strong>
              {#if meta(m)}<span class="small muted">{meta(m)}</span>{/if}
              {#if st !== 'none'}<span class="small line"><Icon name={STATUS_ICON[st]} size={13} /> {statusLine(m, library.viewingsOf(m.id), st)}</span>{/if}
              {#if entry.note}<span class="small note-text">{entry.note}</span>{/if}
            </span>
            {#if m.rating}<span class="stars"><StarRating value={m.rating} size={13} /></span>{/if}
          </a>
        </li>
      {/each}
    </ul>
  {/if}

  {#if editing}
    <div class="row manage">
      <button type="button" class="btn small primary" onclick={stopEditing}>Done</button>
      <span class="spacer"></span>
      <button type="button" class="btn ghost danger" onclick={removeList}><Icon name="trash" size={18} /> Delete list</button>
    </div>
  {/if}
{/if}

<style>
  .back {
    margin: -0.4rem 0 0 -0.6rem;
  }

  .head {
    display: flex;
    align-items: flex-start;
    gap: 0.6rem;
    justify-content: space-between;
  }

  .head h1 {
    margin-bottom: 0.2rem;
    overflow-wrap: anywhere;
  }

  .head h1:focus {
    outline: none;
  }

  .head .btn {
    flex-shrink: 0;
  }

  .desc {
    margin-top: 0.6rem;
    max-width: 760px;
  }

  .about-edit {
    margin-top: 0.8rem;
    max-width: 560px;
  }

  .entries {
    list-style: none;
    margin: 0.8rem 0 0;
    padding: 0;
    max-width: 900px;
  }

  .entries li + li {
    border-top: 1px solid var(--border);
  }

  .row-link {
    display: flex;
    gap: 0.8rem;
    align-items: center;
    padding: 0.55rem 0;
    color: inherit;
    text-decoration: none;
    -webkit-tap-highlight-color: transparent;
  }

  .row-link:hover strong {
    color: var(--accent);
  }

  .num {
    min-width: 1.6rem;
    flex-shrink: 0;
    text-align: right;
    color: var(--text-2);
    font-variant-numeric: tabular-nums;
    font-weight: 700;
  }

  .text {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
  }

  .text strong {
    overflow-wrap: anywhere;
  }

  .line {
    display: inline-flex;
    align-items: center;
    gap: 0.3em;
    color: var(--text-2);
  }

  .note-text {
    margin-top: 0.15rem;
    font-style: italic;
    white-space: pre-line;
    overflow-wrap: anywhere;
  }

  .stars {
    flex: none;
    align-self: flex-start;
    margin-top: 0.2rem;
  }

  /* Editing: each movie on two lines on a phone, one from 700 px. */
  .editing li {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    padding: 0.5rem 0;
    background: var(--bg);
  }

  .editing li.active {
    position: relative;
    z-index: 1;
    background: var(--surface);
    box-shadow: var(--shadow, 0 4px 16px rgb(0 0 0 / 0.3));
    border-radius: var(--radius-sm);
  }

  .editing.dragging {
    user-select: none;
    -webkit-user-select: none;
  }

  .line1,
  .line2 {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-width: 0;
  }

  .line2 .note {
    flex: 1;
    font-size: 0.9rem;
  }

  @media (min-width: 700px) {
    .editing li {
      flex-direction: row;
      align-items: center;
      gap: 0.6rem;
    }

    .line1 {
      flex: 1;
    }

    .line2 .note {
      flex: 0 0 15rem;
    }
  }

  .handle {
    flex-shrink: 0;
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border: none;
    border-radius: var(--radius-sm);
    background: none;
    color: var(--text-2);
    cursor: grab;
    touch-action: none;
    -webkit-touch-callout: none;
    -webkit-user-select: none;
    user-select: none;
  }

  .active .handle {
    cursor: grabbing;
    color: var(--accent);
  }

  .manage {
    margin-top: 1.5rem;
  }

  .spacer {
    flex: 1;
  }

  .empty {
    margin-top: 0.8rem;
  }

  .empty p {
    margin: 0 0 0.6rem;
  }

  .empty .icon {
    color: var(--accent);
  }
</style>
