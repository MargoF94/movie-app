<script lang="ts">
  import Icon from '../components/Icon.svelte';
  import Poster from '../components/Poster.svelte';
  import { STATUS_ICON, STATUS_LABEL } from '../lib/constants';
  import { router } from '../lib/router.svelte';
  import { library } from '../lib/store.svelte';
  import type { Movie, Status } from '../lib/types';
  import { plural } from '../lib/util';
  import { activeViewing, sortViewings } from '../lib/viewings';

  // The library, simple for now: every movie as a poster, or one status (a shelf, as in Reading
  // Log). Filters, sorting and the list view come with logging, in the next step.
  type Shelf = Exclude<Status, 'none'>;
  const SHELVES: { value: Shelf; label: string; short: string; empty: string }[] = [
    { value: 'want', label: 'Want to watch', short: 'Want', empty: 'Nothing on your watchlist yet.' },
    { value: 'watching', label: 'Currently watching', short: 'Watching', empty: 'You’re not watching anything right now.' },
    { value: 'watched', label: 'Watched', short: 'Watched', empty: 'No watched movies yet.' },
    { value: 'stopped', label: 'Didn’t finish', short: 'Didn’t finish', empty: 'No movies you didn’t finish.' },
  ];

  const show = $derived.by((): Shelf | undefined => {
    const v = router.route.query.get('show');
    if (v === 'watchlist') return 'want'; // the address used before statuses
    return SHELVES.some((s) => s.value === v) ? (v as Shelf) : undefined;
  });
  const shelf = $derived(SHELVES.find((s) => s.value === show));

  const counts = $derived.by(() => {
    const c: Partial<Record<Status, number>> = {};
    for (const m of library.movies) {
      const st = library.status(m.id);
      c[st] = (c[st] ?? 0) + 1;
    }
    return c;
  });

  /** The latest viewing first: by its day (unknown days are the oldest), then when it was logged. */
  function lastViewed(m: Movie): string {
    const vs = library.viewingsOf(m.id);
    const v = show === 'watching' ? activeViewing(vs) : sortViewings(vs).at(-1);
    return v ? `${v.date ?? ''}|${v.createdAt}` : '';
  }

  const movies = $derived.by(() => {
    const list = show ? library.movies.filter((m) => library.status(m.id) === show) : library.movies.slice();
    if (show === 'want') return list.sort((a, b) => (b.watchlistAt ?? '').localeCompare(a.watchlistAt ?? ''));
    if (show) {
      const key = new Map(list.map((m) => [m.id, lastViewed(m)]));
      return list.sort((a, b) => key.get(b.id)!.localeCompare(key.get(a.id)!));
    }
    return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  });
</script>

<h1>Library</h1>

<div class="stack">
  <div class="shelves" role="group" aria-label="Status">
    <button type="button" class:on={!show} aria-pressed={!show} onclick={() => router.setQuery({ show: undefined })}>All</button>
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

  <p class="small muted flat" role="status">{plural(movies.length, 'movie')}{shelf ? `: ${shelf.label.toLowerCase()}` : ''}</p>

  {#if movies.length}
    <ul class="grid">
      {#each movies as m (m.id)}
        {@const st = library.status(m.id)}
        <li>
          <a href="#/movie/{m.id}" class="card-link">
            <Poster movie={m} width="100%" />
            <span class="title">{m.title}</span>
            {#if m.year}<span class="small muted">{m.year}</span>{/if}
            {#if !show && st !== 'none'}
              <span class="small muted st"><Icon name={STATUS_ICON[st]} size={14} /> {STATUS_LABEL[st]}</span>
            {/if}
          </a>
        </li>
      {/each}
    </ul>
    <p class="small muted">Filters, sorting and a list view come with logging, in the next update.</p>
  {:else}
    <div class="card empty">
      <p><Icon name={shelf ? STATUS_ICON[shelf.value] : 'film'} size={32} /></p>
      <p>{shelf ? shelf.empty : 'No movies yet.'}</p>
      <p><a class="btn primary" href="#/add"><Icon name="plus" size={18} /> Add a movie</a></p>
    </div>
  {/if}
</div>

<style>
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

  .count {
    font-size: 0.8rem;
    color: var(--text-2);
    font-weight: 400;
    margin-left: 0.15rem;
  }

  .flat {
    margin: 0;
  }

  .st {
    display: inline-flex;
    align-items: center;
    gap: 0.3em;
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

  .card-link {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    color: var(--text);
    text-decoration: none;
  }

  .card-link:hover .title {
    color: var(--accent);
  }

  .title {
    margin-top: 0.4rem;
    font-weight: 600;
    line-height: 1.25;
    overflow-wrap: anywhere;
  }

  .empty p {
    margin: 0 0 0.6rem;
  }

  .empty p:first-child {
    color: var(--accent);
  }
</style>
