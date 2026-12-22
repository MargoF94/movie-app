<script lang="ts">
  import Icon from '../components/Icon.svelte';
  import Poster from '../components/Poster.svelte';
  import { router } from '../lib/router.svelte';
  import { library } from '../lib/store.svelte';
  import { plural } from '../lib/util';
  import { onWatchlist } from '../lib/viewings';

  // The library, simple for now: every movie as a poster, newest first, or just the watchlist.
  // Filters, sorting and the list view come with logging, in the next step.
  const show = $derived(router.route.query.get('show') === 'watchlist' ? 'watchlist' : 'all');
  const movies = $derived(
    (show === 'watchlist' ? library.movies.filter(onWatchlist) : library.movies)
      .slice()
      .sort((a, b) => (show === 'watchlist' ? (b.watchlistAt ?? '').localeCompare(a.watchlistAt ?? '') : b.createdAt.localeCompare(a.createdAt))),
  );
</script>

<h1>Library</h1>

<div class="stack">
  <div class="row">
    <nav class="tabs-inline" aria-label="Which movies">
      <a href="#/library" aria-current={show === 'all' ? 'page' : undefined}>All</a>
      <a href="#/library?show=watchlist" aria-current={show === 'watchlist' ? 'page' : undefined}>Watchlist</a>
    </nav>
    <span class="small muted count">{plural(movies.length, 'movie')}</span>
  </div>

  {#if movies.length}
    <ul class="grid">
      {#each movies as m (m.id)}
        <li>
          <a href="#/movie/{m.id}" class="card-link">
            <Poster movie={m} width="100%" />
            <span class="title">{m.title}</span>
            {#if m.year}<span class="small muted">{m.year}</span>{/if}
          </a>
        </li>
      {/each}
    </ul>
    <p class="small muted">Filters, sorting and a list view come with logging, in the next update.</p>
  {:else}
    <div class="card empty">
      <p><Icon name="film" size={32} /></p>
      <p>{show === 'watchlist' ? 'Nothing on your watchlist yet.' : 'No movies yet.'}</p>
      <p><a class="btn primary" href="#/add"><Icon name="plus" size={18} /> Add a movie</a></p>
    </div>
  {/if}
</div>

<style>
  .tabs-inline {
    display: inline-flex;
    background: var(--surface-2);
    border-radius: var(--radius-sm);
    padding: 3px;
    gap: 3px;
  }

  .tabs-inline a {
    min-height: 44px;
    min-width: 44px;
    display: inline-flex;
    align-items: center;
    padding: 0 1rem;
    border-radius: 4px;
    color: var(--text-2);
    text-decoration: none;
    font-weight: 500;
  }

  .tabs-inline a[aria-current='page'] {
    background: var(--surface);
    color: var(--text);
    box-shadow: var(--shadow);
  }

  .count {
    margin-left: auto;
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
