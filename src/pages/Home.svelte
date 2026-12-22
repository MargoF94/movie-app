<script lang="ts">
  import Icon from '../components/Icon.svelte';
  import Poster from '../components/Poster.svelte';
  import { library } from '../lib/store.svelte';
  import { sync } from '../lib/sync.svelte';
  import type { Movie, Status, Viewing } from '../lib/types';
  import { formatDate, plural } from '../lib/util';
  import { activeViewing } from '../lib/viewings';

  // The first version of Home: getting set up, what I'm watching and what's in the library. Its
  // other sections (recently watched, watchlist picks, goal, pinned movies) come with later steps.
  const count = (st: Status) => library.movies.filter((m) => library.status(m.id) === st).length;
  const recent = $derived(library.movies.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6));
  const watching = $derived(
    library.movies
      .filter((m) => library.status(m.id) === 'watching')
      .map((m) => ({ movie: m, viewing: activeViewing(library.viewingsOf(m.id))! }))
      .sort((a, b) => b.viewing.createdAt.localeCompare(a.viewing.createdAt)),
  );
  /** “Since Dec 20, 2026, up to 40 of 108 min”. */
  function progress(m: Movie, v: Viewing): string {
    const since = v.date ? `Since ${formatDate(v.date)}` : 'Started';
    if (v.stoppedAtMinutes === undefined) return since;
    return `${since}, up to ${v.stoppedAtMinutes}${m.runtimeMinutes ? ` of ${m.runtimeMinutes}` : ''} min`;
  }
  const COUNTS: { status: Status; label: string; href: string }[] = [
    { status: 'watched', label: 'watched', href: '#/library?show=watched' },
    { status: 'watching', label: 'currently watching', href: '#/library?show=watching' },
    { status: 'want', label: 'want to watch', href: '#/library?show=want' },
  ];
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

  {#if watching.length}
    <section class="stack tight" aria-labelledby="watching-h">
      <div class="row">
        <h2 id="watching-h">Currently watching</h2>
        <a class="small more" href="#/library?show=watching">See all</a>
      </div>
      <ul class="watching">
        {#each watching.slice(0, 4) as { movie: m, viewing: v } (m.id)}
          <li>
            <a href="#/movie/{m.id}">
              <Poster movie={m} width="64px" />
              <span class="what">
                <span class="name">{m.title}</span>
                <span class="small muted">{progress(m, v)}</span>
              </span>
            </a>
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  {#if library.movies.length}
    <section class="stack tight" aria-labelledby="recent-h">
      <div class="row">
        <h2 id="recent-h">Recently added</h2>
        <a class="small more" href="#/library">See all</a>
      </div>
      <ul class="recent">
        {#each recent as m (m.id)}
          <li>
            <a href="#/movie/{m.id}">
              <Poster movie={m} width="100%" />
              <span class="small title">{m.title}</span>
            </a>
          </li>
        {/each}
      </ul>
    </section>
    <section class="card" aria-labelledby="lib-h">
      <h2 id="lib-h">Your library</h2>
      <ul class="counts">
        <li><a href="#/library"><strong>{library.movies.length}</strong> {library.movies.length === 1 ? 'movie' : 'movies'}</a></li>
        {#each COUNTS as c (c.status)}
          <li><a href={c.href}><strong>{count(c.status)}</strong> {c.label}</a></li>
        {/each}
      </ul>
    </section>
  {:else}
    <div class="card empty">
      <p><Icon name="film" size={32} /></p>
      <p>Your movies will show here.</p>
      <p><a class="btn primary" href="#/add"><Icon name="plus" size={18} /> Add a movie</a></p>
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

  .counts a {
    display: block;
    min-height: 44px;
    color: var(--text);
    text-decoration: none;
  }

  .counts a:hover strong {
    text-decoration: underline;
  }

  .watching {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.6rem;
  }

  @media (min-width: 560px) {
    .watching {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  .watching a {
    display: flex;
    align-items: center;
    gap: 0.8rem;
    color: var(--text);
    text-decoration: none;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    padding: 0.5rem;
  }

  .watching a:hover {
    border-color: var(--accent);
  }

  .what {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    min-width: 0;
  }

  .name {
    font-weight: 600;
    overflow-wrap: anywhere;
  }

  .counts strong {
    display: block;
    font-size: 1.5rem;
    font-family: var(--font-serif);
    color: var(--accent);
  }

  .tight {
    gap: 0.6rem;
  }

  .tight h2 {
    margin: 0;
    font-size: 1.1rem;
  }

  .more {
    margin-left: auto;
  }

  .recent {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.75rem;
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  @media (min-width: 560px) {
    .recent {
      grid-template-columns: repeat(6, minmax(0, 1fr));
    }
  }

  .recent a {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    color: var(--text);
    text-decoration: none;
  }

  .title {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .empty p {
    margin: 0 0 0.4rem;
  }

  .empty p:first-child {
    color: var(--accent);
  }
</style>
