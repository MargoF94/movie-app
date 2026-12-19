<script lang="ts">
  import Icon from '../components/Icon.svelte';
  import { library } from '../lib/store.svelte';
  import { sync } from '../lib/sync.svelte';
  import { onWatchlist, watchStatus } from '../lib/viewings';
  import { plural } from '../lib/util';

  // The first version of Home: getting set up, and what's in the library. Its sections
  // (recently watched, watchlist picks, goal, pinned movies) come with the later steps.
  const watched = $derived(library.movies.filter((m) => watchStatus(library.viewingsOf(m.id)) === 'watched').length);
  const watchlist = $derived(library.movies.filter(onWatchlist).length);
</script>

<h1>Movie Log</h1>

<div class="stack page">
  {#if !sync.config}
    <a class="card setup" href="#/settings">
      <span class="ic"><Icon name="sync" size={24} /></span>
      <span>
        <strong>Keep your log on all your devices</strong>
        <span class="small muted">Connect your private <code>movie-data</code> repository in Settings → Sync.</span>
      </span>
    </a>
  {/if}
  {#if !library.settings.tmdbKey}
    <a class="card setup" href="#/settings">
      <span class="ic"><Icon name="key" size={24} /></span>
      <span>
        <strong>Find movie details</strong>
        <span class="small muted">Add your free TMDB key in Settings → Movie details, to search for movies.</span>
      </span>
    </a>
  {/if}

  {#if library.movies.length}
    <section class="card" aria-labelledby="lib-h">
      <h2 id="lib-h">Your library</h2>
      <ul class="counts">
        <li><strong>{library.movies.length}</strong> {library.movies.length === 1 ? 'movie' : 'movies'}</li>
        <li><strong>{watched}</strong> watched</li>
        <li><strong>{library.viewings.length}</strong> {library.viewings.length === 1 ? 'viewing' : 'viewings'}</li>
        <li><strong>{watchlist}</strong> on the watchlist</li>
      </ul>
    </section>
  {:else}
    <div class="card empty">
      <p><Icon name="film" size={32} /></p>
      <p>Your movies will show here.</p>
      <p class="small">Adding movies (search TMDB, paste a link, or type it in) comes in the next update.</p>
    </div>
  {/if}
  <p class="small muted">{plural(library.movies.length, 'movie')} saved on this device.</p>
</div>

<style>
  .page {
    max-width: 760px;
  }

  .setup {
    display: flex;
    gap: 0.9rem;
    align-items: flex-start;
    text-decoration: none;
    color: var(--text);
  }

  .setup:hover {
    border-color: var(--accent);
  }

  .setup > span:last-child {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
  }

  .ic {
    color: var(--accent);
    flex: none;
    padding-top: 0.1rem;
  }

  .counts {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.6rem 1rem;
  }

  @media (min-width: 560px) {
    .counts {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }
  }

  .counts strong {
    display: block;
    font-size: 1.5rem;
    font-family: var(--font-serif);
    color: var(--accent);
  }

  .empty p {
    margin: 0 0 0.4rem;
  }

  .empty p:first-child {
    color: var(--accent);
  }
</style>
