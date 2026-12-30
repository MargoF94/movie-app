<script lang="ts">
  import { SvelteSet } from 'svelte/reactivity';
  import BrowseNav from '../components/BrowseNav.svelte';
  import BulkEdit from '../components/BulkEdit.svelte';
  import Icon from '../components/Icon.svelte';
  import Modal from '../components/Modal.svelte';
  import Poster from '../components/Poster.svelte';
  import StarRating from '../components/StarRating.svelte';
  import { choices, FILTERS, label, matches, sortMovies, SORTS, type BrowseContext, type FilterKey, type Filters, type SortKey } from '../lib/browse';
  import type { BulkKind } from '../lib/bulk';
  import { STATUS_ICON, STATUS_LABEL } from '../lib/constants';
  import { prefs, type LibraryView } from '../lib/prefs.svelte';
  import { router } from '../lib/router.svelte';
  import { library } from '../lib/store.svelte';
  import type { Movie, Status } from '../lib/types';
  import { countText, isKindFilter, isShow, KIND_FILTERS, ofKind, yearsText, type KindFilter } from '../lib/shows';
  import { statusLine } from '../lib/viewings';

  // The library: a tab for each status (as in Reading Log), one "Sort and filter" sheet, posters or
  // a list (remembered on this device), and Select to change several movies together. The tab,
  // filters and order live in the address, so Back from a movie returns to the same view. Movies,
  // TV shows or both (?type=), as Reading Log's Books, Manga and Fics, once the library has a show.
  type Shelf = Exclude<Status, 'none'>;
  const SHELVES: { value: Shelf; label: string; short: string; empty: (things: string) => string }[] = [
    { value: 'want', label: 'Want to watch', short: 'Want', empty: () => 'Nothing on your watchlist yet.' },
    { value: 'watching', label: 'Currently watching', short: 'Watching', empty: () => 'You’re not watching anything right now.' },
    { value: 'watched', label: 'Watched', short: 'Watched', empty: (t) => `No watched ${t} yet.` },
    { value: 'stopped', label: 'Didn’t finish', short: 'Didn’t finish', empty: (t) => `No ${t} you didn’t finish.` },
  ];
  /** Long groups in the sheet show this many choices until "Show all". */
  const SHORT_GROUP = 12;

  const q = $derived(router.route.query);
  const show = $derived.by((): Shelf | undefined => {
    const v = q.get('show');
    if (v === 'watchlist') return 'want'; // the address used before statuses
    return SHELVES.some((s) => s.value === v) ? (v as Shelf) : undefined;
  });
  const shelf = $derived(SHELVES.find((s) => s.value === show));

  // Movies, TV shows, or both (no type).
  const type = $derived.by((): KindFilter | undefined => {
    const v = q.get('type');
    return isKindFilter(v) ? v : undefined;
  });
  const typed = $derived(type ? library.movies.filter((m) => ofKind(m, type)) : library.movies);
  const things = $derived(type === 'show' ? 'TV shows' : 'movies');

  const counts = $derived.by(() => {
    const c: Partial<Record<Status, number>> = {};
    for (const m of typed) {
      const st = library.status(m.id);
      c[st] = (c[st] ?? 0) + 1;
    }
    return c;
  });

  const tagsById = $derived(new Map(library.data.tags.filter((t) => !t.deleted).map((t) => [t.id, t])));
  const ctx: BrowseContext = {
    viewingsOf: (id) => library.viewingsOf(id),
    episodesOf: (id) => library.episodesOf(id),
    genreName: (id) => library.genresById.get(id)?.name,
    tagName: (id) => tagsById.get(id)?.name,
  };

  const filters = $derived.by((): Filters => {
    const f: Filters = {};
    for (const { key } of FILTERS) {
      const v = q.get(key);
      if (v) f[key] = v;
    }
    return f;
  });
  const active = $derived(FILTERS.filter((f) => filters[f.key]));
  const defaultSort = $derived<SortKey>(!show || show === 'want' ? 'added' : 'watched');
  const sort = $derived<SortKey>(SORTS.some((s) => s.value === q.get('sort')) ? (q.get('sort') as SortKey) : defaultSort);
  const reversed = $derived(q.get('order') === 'reversed');
  const sortInfo = $derived(SORTS.find((s) => s.value === sort)!);

  const shelfMovies = $derived(show ? typed.filter((m) => library.status(m.id) === show) : typed);
  const results = $derived(sortMovies(shelfMovies.filter((m) => matches(m, filters, ctx)), sort, reversed, ctx));

  function setFilter(key: FilterKey, value: string | undefined) {
    router.setQuery({ [key]: value || undefined });
  }
  function clearFilters() {
    router.setQuery(Object.fromEntries(FILTERS.map((f) => [f.key, undefined])));
  }
  function setSort(value: SortKey) {
    router.setQuery({ sort: value === defaultSort ? undefined : value, order: undefined });
  }
  function setReversed(on: boolean) {
    router.setQuery({ order: on ? 'reversed' : undefined });
  }

  const chipText = (key: FilterKey, value: string) => (key === 'year' ? `Watched in ${value}` : label(key, value, ctx));

  // ---- the sheet ----
  let sheetOpen = $state(false);
  const expanded = new SvelteSet<FilterKey>();

  // ---- posters or a list, kept on this device ----
  const view = $derived(prefs.libraryView);
  const setView = (v: LibraryView) => void prefs.setLibraryView(v);

  // ---- selecting several ----
  let selecting = $state(false);
  const selected = new SvelteSet<string>();
  let bulk = $state<BulkKind | null>(null);
  const allShownPicked = $derived(results.length > 0 && results.every((m) => selected.has(m.id)));

  function toggle(id: string) {
    if (!selected.delete(id)) selected.add(id);
  }
  function stopSelecting() {
    selecting = false;
    selected.clear();
  }
  function pickAllShown() {
    if (allShownPicked) for (const m of results) selected.delete(m.id);
    else for (const m of results) selected.add(m.id);
  }
  // Messages at the bottom of the screen move up above the selection bar while it's there.
  $effect(() => {
    if (!selecting) return;
    document.documentElement.style.setProperty('--toast-lift', '4.25rem');
    return () => document.documentElement.style.removeProperty('--toast-lift');
  });

  /** The latest finished viewing's day; for a movie being watched, when it was started. */
  const watchedLine = (m: Movie) => statusLine(m, library.viewingsOf(m.id), library.status(m.id));

  /** Who made it: a movie's directors, a show's creators. */
  const makers = (m: Movie) =>
    ((isShow(m) ? m.creatorIds : m.directorIds) ?? [])
      .map((id) => library.peopleById.get(id)?.name)
      .filter(Boolean)
      .join(', ');
</script>

{#snippet viewSwitch()}
  <div class="view" role="group" aria-label="View">
    <button type="button" class="btn icon" class:on={view === 'grid'} aria-pressed={view === 'grid'} aria-label="Posters" onclick={() => setView('grid')}>
      <Icon name="grid" size={18} />
    </button>
    <button type="button" class="btn icon" class:on={view === 'list'} aria-pressed={view === 'list'} aria-label="List" onclick={() => setView('list')}>
      <Icon name="list" size={18} />
    </button>
  </div>
{/snippet}

{#snippet tick(on: boolean)}
  <span class="tick" class:on aria-hidden="true">{#if on}<Icon name="check" size={16} />{/if}</span>
{/snippet}

{#snippet gridItem(m: Movie)}
  {@const st = library.status(m.id)}
  <span class="poster">
    <Poster movie={m} width="100%" />
    {#if selecting}{@render tick(selected.has(m.id))}{/if}
  </span>
  <span class="title">{m.title}{#if isShow(m)}<span class="visually-hidden">, TV show</span>{/if}</span>
  <span class="small muted">{yearsText(m)}{!show && st !== 'none' ? `${m.year ? ' · ' : ''}${STATUS_LABEL[st]}` : ''}</span>
  {#if m.rating}<StarRating value={m.rating} size={13} />{/if}
{/snippet}

{#snippet rowItem(m: Movie)}
  {@const st = library.status(m.id)}
  {#if selecting}{@render tick(selected.has(m.id))}{/if}
  <Poster movie={m} width="54px" />
  <span class="text">
    <strong>{m.title}</strong>
    {#if isShow(m) || m.year || makers(m)}
      <span class="small muted">{[isShow(m) ? 'TV show' : '', yearsText(m), makers(m)].filter(Boolean).join(' · ')}</span>
    {/if}
    <span class="small line"><Icon name={STATUS_ICON[st]} size={13} /> {watchedLine(m)}</span>
  </span>
  {#if m.rating}<span class="stars"><StarRating value={m.rating} size={13} /></span>{/if}
{/snippet}

<div class="head">
  {#if selecting}
    <h1>{selected.size ? `${selected.size} selected` : 'Select movies'}</h1>
    <span class="spacer"></span>
    <button type="button" class="btn small" onclick={stopSelecting}>Done</button>
  {:else}
    <h1>Library</h1>
    <span class="spacer"></span>
    {@render viewSwitch()}
    <button type="button" class="btn small" onclick={() => (selecting = true)} disabled={!library.movies.length}>Select</button>
  {/if}
</div>
{#if !selecting}<BrowseNav current="library" />{/if}

<div class="stack" class:with-bar={selecting}>
  <div class="shelves" role="group" aria-label="Status">
    <button type="button" class:on={!show} aria-pressed={!show} aria-label="All, {typed.length}" onclick={() => router.setQuery({ show: undefined })}>
      <span>All</span>
      <span class="count">{typed.length}</span>
    </button>
    {#each SHELVES as sh (sh.value)}
      <button
        type="button"
        class:on={show === sh.value}
        aria-pressed={show === sh.value}
        aria-label="{sh.label}, {counts[sh.value] ?? 0}"
        onclick={() => router.setQuery({ show: show === sh.value ? undefined : sh.value })}
      >
        <span class="long">{sh.label}</span><span class="short" aria-hidden="true">{sh.short}</span>
        <span class="count">{counts[sh.value] ?? 0}</span>
      </button>
    {/each}
  </div>

  {#if library.hasShows || type}
    <div class="types" role="group" aria-label="Movies or TV shows">
      <button type="button" class="chip" class:on={!type} aria-pressed={!type} onclick={() => router.setQuery({ type: undefined })}>Both</button>
      {#each KIND_FILTERS as k (k.value)}
        <button type="button" class="chip" class:on={type === k.value} aria-pressed={type === k.value} onclick={() => router.setQuery({ type: k.value })}>
          {#if k.value === 'show'}<Icon name="tv" size={15} />{:else}<Icon name="film" size={15} />{/if}
          {k.label}
        </button>
      {/each}
    </div>
  {/if}

  {#if library.movies.length}
    <div class="tools">
      <button type="button" class="btn" onclick={() => (sheetOpen = true)} aria-haspopup="dialog">
        <Icon name="sliders" size={18} /> Sort and filter
        {#if active.length}<span class="badge">{active.length}<span class="visually-hidden">{active.length === 1 ? ' filter' : ' filters'} on</span></span>{/if}
      </button>
    </div>

    {#if active.length}
      <ul class="active" aria-label="Filters on">
        {#each active as f (f.key)}
          <li>
            <button type="button" class="chip on" aria-label="Remove filter: {f.label}, {chipText(f.key, filters[f.key]!)}" onclick={() => setFilter(f.key, undefined)}>
              {chipText(f.key, filters[f.key]!)}
              <Icon name="close" size={14} />
            </button>
          </li>
        {/each}
        {#if active.length > 1}<li><button type="button" class="btn ghost small" onclick={clearFilters}>Clear all</button></li>{/if}
      </ul>
    {/if}

    <p class="small muted flat" role="status">{countText(results, type)} · {sortInfo.label.toLowerCase()}, {(reversed ? sortInfo.reversed : sortInfo.first).toLowerCase()}</p>
  {/if}

  {#if results.length}
    {#if view === 'grid'}
      <ul class="grid">
        {#each results as m (m.id)}
          <li class:picked={selected.has(m.id)}>
            {#if selecting}
              <button type="button" class="card-link" aria-pressed={selected.has(m.id)} onclick={() => toggle(m.id)}>{@render gridItem(m)}</button>
            {:else}
              <a href="#/movie/{m.id}" class="card-link">{@render gridItem(m)}</a>
            {/if}
          </li>
        {/each}
      </ul>
    {:else}
      <ul class="rows">
        {#each results as m (m.id)}
          <li class:picked={selected.has(m.id)}>
            {#if selecting}
              <button type="button" class="row-link" aria-pressed={selected.has(m.id)} onclick={() => toggle(m.id)}>{@render rowItem(m)}</button>
            {:else}
              <a href="#/movie/{m.id}" class="row-link">{@render rowItem(m)}</a>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
  {:else if active.length && shelfMovies.length}
    <div class="card empty">
      <p>No {things} match these filters.</p>
      <p><button type="button" class="btn" onclick={clearFilters}>Clear filters</button></p>
    </div>
  {:else}
    <div class="card empty">
      <p class="icon"><Icon name={shelf ? STATUS_ICON[shelf.value] : type === 'show' ? 'tv' : 'film'} size={32} /></p>
      <p>{shelf ? shelf.empty(things) : `No ${things} yet.`}</p>
      <p><a class="btn primary" href="#/add"><Icon name="plus" size={18} /> {type === 'show' ? 'Add a TV show' : 'Add a movie'}</a></p>
    </div>
  {/if}
</div>

{#if selecting}
  <div class="selectbar" role="toolbar" aria-label="Change the selected movies">
    <button type="button" class="btn small ghost" onclick={pickAllShown} disabled={!results.length}>
      {allShownPicked ? 'None' : `All ${results.length}`}
    </button>
    <span class="spacer"></span>
    <button type="button" class="btn small" disabled={!selected.size} onclick={() => (bulk = 'tags')}>Tags</button>
    <button type="button" class="btn small" disabled={!selected.size} onclick={() => (bulk = 'genres')}>Genres</button>
    <button type="button" class="btn small" disabled={!selected.size} onclick={() => (bulk = 'series')}>Series</button>
    <button type="button" class="btn small" disabled={!selected.size} onclick={() => (bulk = 'lists')}>Lists</button>
  </div>
{/if}

<BulkEdit kind={bulk} ids={[...selected]} onclose={() => (bulk = null)} />

<Modal open={sheetOpen} title="Sort and filter" onclose={() => (sheetOpen = false)}>
  <div class="stack sheet">
    <section aria-labelledby="sort-h">
      <h3 id="sort-h">Sort by</h3>
      <div class="choices">
        {#each SORTS as s (s.value)}
          <button type="button" class="chip" class:on={sort === s.value} aria-pressed={sort === s.value} onclick={() => setSort(s.value)}>{s.label}</button>
        {/each}
      </div>
      <div class="choices" role="group" aria-label="Order">
        <button type="button" class="chip" class:on={!reversed} aria-pressed={!reversed} onclick={() => setReversed(false)}>{sortInfo.first}</button>
        <button type="button" class="chip" class:on={reversed} aria-pressed={reversed} onclick={() => setReversed(true)}>{sortInfo.reversed}</button>
      </div>
    </section>
    {#each FILTERS as f (f.key)}
      {@const opts = choices(shelfMovies, f.key, filters, ctx)}
      {@const chosen = filters[f.key]}
      {@const long = opts.length > SHORT_GROUP + 2 && !expanded.has(f.key)}
      {@const shown = long ? opts.filter((o, i) => i < SHORT_GROUP || o.value === chosen) : opts}
      {#if opts.length || chosen}
        <section aria-labelledby="{f.key}-h">
          <h3 id="{f.key}-h">{f.label}</h3>
          <div class="choices">
            {#each shown as o (o.value)}
              <button
                type="button"
                class="chip"
                class:on={chosen === o.value}
                aria-pressed={chosen === o.value}
                onclick={() => setFilter(f.key, chosen === o.value ? undefined : o.value)}
              >
                {o.label} <span class="n">{o.count}</span>
              </button>
            {/each}
            {#if chosen && !opts.some((o) => o.value === chosen)}
              <button type="button" class="chip on" aria-pressed="true" onclick={() => setFilter(f.key, undefined)}>{chipText(f.key, chosen)} <span class="n">0</span></button>
            {/if}
            {#if long}
              <button type="button" class="btn ghost small" onclick={() => expanded.add(f.key)}>Show all {opts.length}</button>
            {/if}
          </div>
        </section>
      {/if}
    {/each}
  </div>
  {#snippet footer()}
    <button type="button" class="btn ghost" onclick={clearFilters} disabled={!active.length}>Clear all</button>
    <button type="button" class="btn primary" onclick={() => (sheetOpen = false)}>Show {countText(results, type)}</button>
  {/snippet}
</Modal>

<style>
  .head {
    display: flex;
    align-items: center;
    gap: 0.6rem;
  }

  .spacer {
    flex: 1;
  }

  .shelves {
    display: flex;
    border-bottom: 1px solid var(--border);
    overflow-x: auto;
    scrollbar-width: none;
  }

  .shelves button {
    flex-shrink: 0;
    min-height: 44px;
    min-width: 44px;
    border: none;
    background: none;
    color: var(--text-2);
    font: inherit;
    font-weight: 500;
    padding: 0.6rem 0.8rem;
    border-bottom: 2px solid transparent;
    margin-bottom: -1px;
    white-space: nowrap;
    cursor: pointer;
  }

  .shelves button:hover {
    color: var(--text);
  }

  .shelves button.on {
    color: var(--accent);
    border-bottom-color: var(--accent);
    font-weight: 600;
  }

  .short {
    display: none;
  }

  .count {
    font-size: 0.8rem;
    color: var(--text-2);
    font-weight: 400;
    margin-left: 0.15rem;
  }

  /* Phones: short names, each count under its name, so all five fit across the screen. */
  @media (max-width: 700px) {
    .shelves button {
      flex: 1 0 auto;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      line-height: 1.2;
      padding: 0.35rem 0.3rem;
      font-size: 0.9rem;
    }

    .long {
      display: none;
    }

    .short {
      display: inline;
    }

    .count {
      margin-left: 0;
      font-size: 0.75rem;
    }
  }

  .flat {
    margin: 0;
  }

  .tools {
    display: flex;
    gap: 0.5rem;
    align-items: center;
  }

  /* Movies, TV shows or both. */
  .types {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
  }

  .view {
    display: inline-flex;
    border: 1px solid var(--field-border);
    border-radius: var(--radius-sm);
    overflow: hidden;
  }

  .view .btn {
    border: none;
    border-radius: 0;
  }

  .view .on {
    background: var(--accent-soft);
    color: var(--accent);
  }

  .badge {
    display: inline-grid;
    place-items: center;
    min-width: 1.4rem;
    height: 1.4rem;
    padding: 0 0.3rem;
    border-radius: 999px;
    background: var(--accent);
    color: var(--accent-contrast);
    font-size: 0.78rem;
    font-weight: 700;
  }

  .chip {
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    min-height: 44px;
    padding: 0 0.9rem;
    border-radius: 999px;
    border: 1px solid var(--field-border);
    background: var(--surface);
    color: var(--text);
    font: inherit;
    font-size: 0.92rem;
    line-height: 1.2;
    cursor: pointer;
    text-align: left;
  }

  .chip.on {
    border-color: var(--accent);
    background: var(--accent-soft);
    font-weight: 600;
  }

  .chip .n {
    color: var(--text-2);
    font-weight: 400;
    font-size: 0.82rem;
  }

  .choices {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
    margin-top: 0.45rem;
  }

  .active {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
    align-items: center;
  }

  .sheet h3 {
    margin: 0;
    font-size: 0.95rem;
  }

  .sheet section + section {
    border-top: 1px solid var(--border);
    padding-top: 0.8rem;
  }

  .grid {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 1rem 0.9rem;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  @media (min-width: 560px) {
    .grid {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }

  @media (min-width: 760px) {
    .grid {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }
  }

  @media (min-width: 1100px) {
    .grid {
      grid-template-columns: repeat(5, minmax(0, 1fr));
    }
  }

  @media (min-width: 1300px) {
    .grid {
      grid-template-columns: repeat(6, minmax(0, 1fr));
    }
  }

  .card-link,
  .row-link {
    color: var(--text);
    text-decoration: none;
  }

  button.card-link,
  button.row-link {
    width: 100%;
    border: none;
    background: none;
    padding: 0;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }

  .card-link {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
  }

  @media (hover: hover) {
    .card-link:hover .title,
    .row-link:hover strong {
      color: var(--accent);
    }
  }

  .poster {
    position: relative;
    display: block;
    border-radius: var(--radius-sm);
  }

  .tick {
    display: grid;
    place-items: center;
    width: 1.7rem;
    height: 1.7rem;
    border-radius: 50%;
    border: 2px solid #fff;
    background: rgb(0 0 0 / 0.35);
    color: var(--accent-contrast);
    flex: none;
  }

  .poster .tick {
    position: absolute;
    top: 0.45rem;
    right: 0.45rem;
  }

  .tick.on {
    background: var(--accent);
    border-color: var(--accent);
  }

  .picked .poster {
    outline: 3px solid var(--accent);
    outline-offset: 2px;
  }

  .title {
    margin-top: 0.4rem;
    font-weight: 600;
    line-height: 1.25;
    overflow-wrap: anywhere;
  }

  .rows {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .rows li + li {
    border-top: 1px solid var(--border);
  }

  .row-link {
    display: flex;
    gap: 0.8rem;
    align-items: center;
    padding: 0.55rem 0;
  }

  .row-link .tick {
    border-color: var(--field-border);
    background: none;
  }

  .row-link .tick.on {
    background: var(--accent);
    border-color: var(--accent);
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
  }

  .stars {
    flex: none;
    align-self: flex-start;
    margin-top: 0.2rem;
  }

  .with-bar {
    padding-bottom: 4.5rem;
  }

  .selectbar {
    position: fixed;
    left: 0;
    right: 0;
    bottom: calc(var(--nav-h) + env(safe-area-inset-bottom));
    z-index: 19;
    display: flex;
    gap: 0.5rem;
    align-items: center;
    padding: 0.5rem max(1rem, env(safe-area-inset-right)) 0.5rem max(1rem, env(safe-area-inset-left));
    overflow-x: auto;
    scrollbar-width: none;
    background: var(--surface);
    border-top: 1px solid var(--border);
    box-shadow: 0 -6px 18px rgb(0 0 0 / 0.18);
  }

  @media (min-width: 900px) {
    .selectbar {
      left: 220px;
      bottom: 0;
      padding-bottom: calc(0.5rem + env(safe-area-inset-bottom));
    }
  }

  .empty p {
    margin: 0 0 0.6rem;
  }

  .empty .icon {
    color: var(--accent);
  }
</style>
