<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import Icon from '../components/Icon.svelte';
  import Poster from '../components/Poster.svelte';
  import { browseIndex, type BrowseContext } from '../lib/browse';
  import { STATUS_LABEL } from '../lib/constants';
  import { peopleIndex, ROLE_WORD, type Role } from '../lib/people';
  import { router } from '../lib/router.svelte';
  import { buildIndex, GROUPS, search, snippet, type Hit, type HitKind } from '../lib/search';
  import { isShow, yearsText } from '../lib/shows';
  import { seriesIndex } from '../lib/series';
  import { library } from '../lib/store.svelte';
  import type { Movie } from '../lib/types';
  import { plural } from '../lib/util';

  // Search everything on this device, so it works offline: titles in any script, people, series,
  // lists, genres and tags, then the words in my reviews and notes, shown around the match. As
  // Reading Log's search. The results follow every key; what's typed goes in the address (?q=)
  // after a pause, and straight away when a result is opened, so Back shows the same results.
  let query = $state(router.route.query.get('q') ?? '');

  const tagsById = $derived(new Map(library.data.tags.filter((t) => !t.deleted).map((t) => [t.id, t])));
  const ctx: BrowseContext = {
    viewingsOf: (id) => library.viewingsOf(id),
    genreName: (id) => library.genresById.get(id)?.name,
    tagName: (id) => tagsById.get(id)?.name,
  };
  // Made ready once each time the library changes, then searched on every key.
  const index = $derived(
    buildIndex({
      movies: library.movies,
      viewings: library.viewings,
      people: peopleIndex(library.movies, library.watchedIds, library.peopleById),
      series: seriesIndex(library.movies, library.collectionsById.values(), library.watchedIds),
      lists: library.lists,
      genres: browseIndex(library.movies, 'genre', ctx, library.watchedIds),
      tags: browseIndex(library.movies, 'tag', ctx, library.watchedIds),
    }),
  );
  const results = $derived(search(index, query));
  const hitsOf = (k: HitKind): Hit[] => results[k];
  const found = $derived(GROUPS.filter((g) => results[g.kind].length > 0));
  const total = $derived(found.reduce((n, g) => n + results[g.kind].length, 0));
  const typed = $derived(query.trim());
  // One kind only (?in=), when it has results; otherwise everything.
  const chosen = $derived(GROUPS.find((g) => g.kind === router.route.query.get('in'))?.kind);
  const filter = $derived(chosen && results[chosen].length ? chosen : undefined);
  const groups = $derived(filter ? found.filter((g) => g.kind === filter) : found);
  const addLink = $derived(`#/add?q=${encodeURIComponent(typed)}`);

  // Long results come 50 at a time in each group.
  const STEP = 50;
  let more = $state<Partial<Record<HitKind, number>>>({});
  const limitOf = (k: HitKind) => more[k] ?? STEP;

  // Not on every key: Safari refuses a page that changes its address too often.
  let timer: ReturnType<typeof setTimeout> | undefined;
  let settled = $state(true);
  function changed() {
    more = {};
    settled = false;
    clearTimeout(timer);
    timer = setTimeout(save, 500);
  }
  function save() {
    clearTimeout(timer);
    settled = true;
    const q = typed || undefined;
    if ((router.route.query.get('q') ?? undefined) !== q) router.setQuery({ q });
  }
  onDestroy(() => clearTimeout(timer));

  // Opened to search: ready to type. Back to the results: they stay in view. (Svelte's autofocus
  // leaves the focus on the Search link just tapped.)
  let input: HTMLInputElement | undefined = $state();
  onMount(() => {
    if (!typed) input?.focus();
  });

  function setFilter(k?: HitKind) {
    clearTimeout(timer);
    settled = true;
    router.setQuery({ q: typed || undefined, in: k });
  }

  function submit(e: SubmitEvent) {
    e.preventDefault();
    save();
    // On a phone, the Search key puts the keyboard away, so the results can be seen.
    if (matchMedia('(pointer: coarse)').matches) (document.activeElement as HTMLElement | null)?.blur();
  }

  // Said by screen readers once typing pauses, not on every key.
  const summary = $derived(!typed ? '' : total ? `${plural(total, 'result')} for “${typed}”` : `Nothing matches “${typed}”`);

  const roleWords = (roles: Role[]) => roles.map((r) => ROLE_WORD[r]).join(', ').replace(/^./, (x) => x.toUpperCase());
  function movieLine(m: Movie): string {
    // Who made it: a movie's directors, a show's creators.
    const makers = ((isShow(m) ? m.creatorIds : m.directorIds) ?? [])
      .map((id) => library.peopleById.get(id)?.name)
      .filter(Boolean)
      .slice(0, 2)
      .join(', ');
    const status = library.status(m.id);
    return [isShow(m) ? 'TV show' : '', yearsText(m), makers, status === 'none' ? '' : STATUS_LABEL[status]].filter(Boolean).join(' · ');
  }
  /** Movies are "Movies and shows" once the library has a TV show. */
  const groupLabel = (g: { kind: HitKind; label: string }) => (g.kind === 'movie' && library.hasShows ? 'Movies and shows' : g.label);
</script>

<h1 class="visually-hidden">Search</h1>
<form class="box" role="search" onsubmit={submit}>
  <Icon name="search" size={20} />
  <label class="visually-hidden" for="q">Search your movies</label>
  <input
    id="q"
    type="search"
    bind:this={input}
    bind:value={query}
    oninput={changed}
    placeholder="Titles, people, series, lists, tags, notes…"
    autocomplete="off"
    autocorrect="off"
    autocapitalize="off"
    spellcheck="false"
    enterkeyhint="search"
  />
  <p class="visually-hidden" role="status">{settled ? summary : ''}</p>
</form>

{#snippet marked(h: Hit, radius?: number)}
  {@const s = snippet(h.source, h.at, h.length, radius)}
  {s.before}<mark>{s.match}</mark>{s.after}
{/snippet}

{#snippet hit(h: Hit)}
  <a class="hit" href={h.href} onclick={save}>
    {#if h.kind === 'movie'}
      <span class="pic"><Poster movie={h.movie} width="40px" /></span>
      <span class="body">
        <span class="name">{#if h.where}{h.movie.title}{:else}{@render marked(h)}{/if}</span>
        {#if h.where}<span class="small">{h.where}: {@render marked(h)}</span>{/if}
        <span class="small muted">{movieLine(h.movie)}</span>
      </span>
    {:else if h.kind === 'person'}
      <span class="pic ic" aria-hidden="true"><Icon name="person" size={20} /></span>
      <span class="body">
        <span class="name">{#if h.where}{h.row.person.name}{:else}{@render marked(h)}{/if}</span>
        {#if h.where}<span class="small">{h.where}: {@render marked(h)}</span>{/if}
        <span class="small muted">{roleWords(h.row.roles)} · {plural(h.row.movies, 'movie')}</span>
      </span>
    {:else if h.kind === 'series'}
      <span class="pic"><Poster movie={h.row.movies[0]} width="40px" /></span>
      <span class="body">
        <span class="name">{@render marked(h)}</span>
        <span class="small muted">Series · {h.row.total ? `${h.row.have} of ${h.row.total} in your library` : plural(h.row.have, 'movie')}</span>
      </span>
    {:else if h.kind === 'list'}
      <span class="pic ic" aria-hidden="true"><Icon name="list" size={20} /></span>
      <span class="body">
        <span class="name">{@render marked(h)}</span>
        <span class="small muted">{h.list.ranked ? 'Ranked list' : 'List'} · {plural(h.count, 'movie')}</span>
      </span>
    {:else if h.kind === 'tag'}
      <span class="pic ic" aria-hidden="true"><Icon name="tag" size={20} /></span>
      <span class="body">
        <span class="name">{@render marked(h)}</span>
        <span class="small muted">{h.type === 'genre' ? 'Genre' : 'Tag'} · {plural(h.entry.movies, 'movie')}</span>
      </span>
    {:else}
      {#if h.movie}
        <span class="pic"><Poster movie={h.movie} width="40px" /></span>
      {:else}
        <span class="pic ic" aria-hidden="true"><Icon name="note" size={20} /></span>
      {/if}
      <span class="body">
        {#if h.hidden}
          <span class="words muted">Found in a spoiler, so it stays hidden here.</span>
        {:else}
          <span class="words">{@render marked(h, 60)}</span>
        {/if}
        <span class="small muted">{h.where} · {h.title}</span>
      </span>
    {/if}
  </a>
{/snippet}

{#if !typed}
  <p class="muted hint">
    Search your movies on this device: titles in any language, people, series, lists, genres and tags, and the words in your reviews and notes.
    It works offline too.
  </p>
{:else if !total}
  <div class="empty">
    <p>Nothing in your library matches “{typed}”.</p>
    <p class="flat"><a class="btn" href={addLink} onclick={save}><Icon name="plus" size={18} /> Look for it to add it</a></p>
  </div>
{:else}
  {#if found.length > 1}
    <div class="kinds" role="group" aria-label="Show">
      <button type="button" class:on={!filter} aria-pressed={!filter} aria-label="All, {total}" onclick={() => setFilter()}>
        All <span class="count">{total}</span>
      </button>
      {#each found as g (g.kind)}
        <button
          type="button"
          class:on={filter === g.kind}
          aria-pressed={filter === g.kind}
          aria-label="{groupLabel(g)}, {results[g.kind].length}"
          onclick={() => setFilter(filter === g.kind ? undefined : g.kind)}
        >
          {groupLabel(g)} <span class="count">{results[g.kind].length}</span>
        </button>
      {/each}
    </div>
  {/if}

  {#each groups as g (g.kind)}
    {@const hits = hitsOf(g.kind)}
    <section class="group" aria-labelledby="found-{g.kind}">
      <h2 id="found-{g.kind}">{groupLabel(g)}</h2>
      <ul class="hits">
        {#each hits.slice(0, limitOf(g.kind)) as h (h.key)}
          <li>{@render hit(h)}</li>
        {/each}
      </ul>
      {#if hits.length > limitOf(g.kind)}
        <p class="flat">
          <button type="button" class="btn small" onclick={() => (more = { ...more, [g.kind]: limitOf(g.kind) + STEP })}>
            Show more ({hits.length - limitOf(g.kind)} more)
          </button>
        </p>
      {/if}
    </section>
  {/each}

  <p class="small muted add">Not in your library? <a href={addLink} onclick={save}>Look for “{typed}” to add it</a>.</p>
{/if}

<style>
  .box {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    border: 1px solid var(--field-border);
    background: var(--surface);
    border-radius: var(--radius);
    padding: 0 0.7rem;
    margin-top: 0.4rem;
    color: var(--text-2);
    max-width: 760px;
  }

  .box:focus-within {
    outline: 2px solid var(--accent);
    outline-offset: -1px;
  }

  .box input {
    flex: 1;
    min-width: 0;
    min-height: 46px;
    border: none;
    background: none;
    font-size: 1.05rem;
    padding: 0.6rem 0;
    outline: none;
    box-shadow: none;
  }

  .hint {
    margin-top: 0.9rem;
    max-width: 640px;
  }

  .kinds {
    display: flex;
    margin-top: 0.6rem;
    border-bottom: 1px solid var(--border);
    overflow-x: auto;
    scrollbar-width: none;
    max-width: 760px;
  }

  .kinds button {
    flex-shrink: 0;
    min-height: 44px;
    min-width: 44px;
    border: none;
    background: none;
    color: var(--text-2);
    font: inherit;
    font-weight: 500;
    padding: 0.6rem 0.7rem;
    border-bottom: 2px solid transparent;
    margin-bottom: -1px;
    white-space: nowrap;
    cursor: pointer;
  }

  .kinds button:hover {
    color: var(--text);
  }

  .kinds button.on {
    color: var(--accent);
    border-bottom-color: var(--accent);
    font-weight: 600;
  }

  .count {
    font-size: 0.8rem;
    color: var(--text-2);
    font-weight: 400;
    margin-left: 0.1rem;
  }

  .group h2 {
    font-size: 1.05rem;
    margin: 1.2rem 0 0.1rem;
  }

  .hits {
    list-style: none;
    margin: 0;
    padding: 0;
    max-width: 760px;
  }

  .hit {
    display: flex;
    gap: 0.75rem;
    align-items: center;
    min-height: 44px;
    padding: 0.55rem 0;
    border-bottom: 1px solid var(--border);
    color: var(--text);
    text-decoration: none;
  }

  .hit:hover .name,
  .hit:hover .words {
    text-decoration: underline;
  }

  .pic {
    flex: none;
    width: 40px;
  }

  .ic {
    height: 40px;
    border-radius: 50%;
    background: var(--surface-2);
    color: var(--text-2);
    display: grid;
    place-items: center;
  }

  .body {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .name {
    font-weight: 600;
  }

  .words {
    display: -webkit-box;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  mark {
    background: var(--accent-soft);
    background: color-mix(in srgb, var(--accent) 28%, transparent);
    color: inherit;
    font-weight: 700;
    border-radius: 2px;
  }

  .empty .btn {
    margin-top: 0.4rem;
  }

  .add {
    margin-top: 1rem;
    max-width: 760px;
  }
</style>
