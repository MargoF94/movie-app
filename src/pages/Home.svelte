<script lang="ts">
  import GoalCard from '../components/GoalCard.svelte';
  import HomeCustomize from '../components/HomeCustomize.svelte';
  import Icon from '../components/Icon.svelte';
  import Poster from '../components/Poster.svelte';
  import { db } from '../lib/db';
  import { allEpisodes, changedElsewhere, epOfInfo, epText, markedMessage, nextEpisode, sameEp, type EpisodeInfo, type EpisodeList } from '../lib/episodes';
  import { didntFinish, homeLayout, stoppedLine, watchedLately, watchlistPicks, type HomeSectionId } from '../lib/home';
  import { countText, isShow, progressOf, progressText } from '../lib/shows';
  import { library } from '../lib/store.svelte';
  import { sync } from '../lib/sync.svelte';
  import { toasts } from '../lib/toast.svelte';
  import type { Movie, Status, Viewing } from '../lib/types';
  import { formatDate, today } from '../lib/util';
  import { activeViewing } from '../lib/viewings';

  // Home: getting set up (until sync is on), then its sections in the order chosen in Customize, some
  // maybe hidden: Pinned, Currently watching, this year's goal, Watched in the last 12 months, Didn't
  // finish, From your watchlist, Recently added, Your library. A section only shows when there's
  // something in it; the goal shows a button to set one.
  const now = today();
  const layout = $derived(homeLayout(library.settings.homeSections));
  const shows = (id: HomeSectionId) => layout.some((s) => s.id === id && !s.hidden);

  const count = (st: Status) => library.movies.filter((m) => library.status(m.id) === st).length;
  const recent = $derived(library.movies.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6));
  // Pinned movies have their own section, so they aren't repeated in Currently watching or the
  // watchlist picks (unless Pinned is hidden).
  const pinned = $derived(shows('pinned') ? library.pinned : []);
  const pinnedIds = $derived(new Set(pinned.map((m) => m.id)));
  const watching = $derived(
    library.movies
      .filter((m) => library.status(m.id) === 'watching' && !pinnedIds.has(m.id))
      .map((m) => ({ movie: m, viewing: activeViewing(library.viewingsOf(m.id))! }))
      .sort((a, b) => b.viewing.createdAt.localeCompare(a.viewing.createdAt)),
  );
  // Watched in the last 12 months: each movie once, on its latest viewing. The newest 12 first, the
  // rest with Show all, so Home stays short after a busy year.
  const FIRST = 12;
  const lately = $derived(watchedLately(library.viewings, (id) => library.moviesById.get(id), now));
  let showAll = $state(false);
  const latelyShown = $derived(showAll ? lately : lately.slice(0, FIRST));
  const stopped = $derived(didntFinish(library.movies, (id) => library.viewingsOf(id), (id) => library.status(id)));
  // Six from the watchlist: a new set each day.
  const picks = $derived(watchlistPicks(library.movies, (m) => library.status(m.id) === 'want' && !pinnedIds.has(m.id), now));

  /**
   * “Since Dec 20, 2026, up to 40 of 108 min”; for a show, “…, up to season 2, episode 5”, or just
   * “Since Dec 20, 2026” when its next episode is shown under it.
   */
  function progress(m: Movie, v: Viewing, next?: EpisodeInfo): string {
    const since = v.date ? `Since ${formatDate(v.date)}` : 'Started';
    const far = next ? undefined : progressText(v, m, true);
    return far ? `${since}, up to ${far}` : since;
  }

  // A show's next episode: from its list kept on the device (with its title and the day it airs),
  // else numbered from the show's seasons. Watched marks it as watched today, as on the show's page.
  const listIds = $derived(
    [...new Set(watching.filter((w) => isShow(w.movie) && w.movie.tvmazeId).map((w) => w.movie.tvmazeId!))].sort((a, b) => a - b).join(','),
  );
  let lists = $state.raw(new Map<number, EpisodeList>());
  $effect(() => {
    const ids = listIds ? listIds.split(',').map(Number) : [];
    db.episodeLists
      .bulkGet(ids)
      .then((found) => {
        if (listIds === ids.join(',')) lists = new Map(found.filter((l) => !!l).map((l) => [l.tvmazeId, l]));
      })
      .catch(() => {});
  });
  const listOf = (m: Movie) => (m.tvmazeId ? lists.get(m.tvmazeId) : undefined);
  const nextOf = (m: Movie, v: Viewing) => (isShow(m) ? nextEpisode(allEpisodes(m, listOf(m)), progressOf(v)) : undefined);
  const aired = (e: EpisodeInfo) => !e.airdate || e.airdate <= today();

  async function watchedNext(m: Movie, e: EpisodeInfo) {
    const ep = epOfInfo(e);
    if (!sync.settled) {
      await sync.fresh();
      // Another device may have moved on meanwhile: mark only what's still up next.
      const show = library.movie(m.id);
      const v = show && activeViewing(library.viewingsOf(show.id));
      const now = show && v ? nextOf(show, v) : undefined;
      if (!now || !sameEp(epOfInfo(now), ep)) return toasts.show(changedElsewhere(m.title, now), 'info');
    }
    const r = await library.markEpisodes(m, [ep], { date: today(), list: listOf(m) });
    if (r) toasts.show(markedMessage(`Marked ${epText(ep)} as watched today`, m.title, r), 'info', undefined, { label: 'Undo', run: () => void r.undo() });
  }
  /** Under a pinned poster: what it is to me now. */
  const PINNED_NOTE: Record<Status, string> = { want: 'On watchlist', watching: 'Watching', watched: 'Watched', stopped: 'Didn’t finish', none: '' };
  const COUNTS: { status: Status; label: string; href: string }[] = [
    { status: 'watched', label: 'watched', href: '#/library?show=watched' },
    { status: 'watching', label: 'currently watching', href: '#/library?show=watching' },
    { status: 'want', label: 'want to watch', href: '#/library?show=want' },
  ];

  // Customize: Home is one setting shared by every device, so just after opening the app it waits
  // for the first sync, as other edits do.
  let customizing = $state(false);
  let preparing = $state(false);
  async function customize() {
    if (!sync.settled) {
      preparing = true;
      try {
        await sync.fresh();
      } finally {
        preparing = false;
      }
    }
    customizing = true;
  }
</script>

<div class="row page-head">
  <h1>Movie Log</h1>
  {#if library.movies.length}
    <button type="button" class="btn ghost small" onclick={customize} disabled={preparing} aria-label={preparing ? undefined : 'Customize Home'}>
      <Icon name="sliders" size={18} />
      {preparing ? 'Getting the latest…' : 'Customize'}
    </button>
  {/if}
</div>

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

  {#if library.movies.length}
    {#each layout as section (section.id)}
      {#if section.hidden}
        <!-- hidden in Customize -->
      {:else if section.id === 'pinned'}
        {#if pinned.length}
          <section class="stack tight" aria-labelledby="pinned-h">
            <div class="row">
              <h2 id="pinned-h" class="with-icon"><Icon name="pin" size={18} filled />Pinned</h2>
            </div>
            <ul class="recent pinned">
              {#each pinned as m (m.id)}
                <li>
                  <a href="#/movie/{m.id}">
                    <Poster movie={m} width="100%" />
                    <span class="small title">{m.title}</span>
                    {#if PINNED_NOTE[library.status(m.id)]}<span class="small muted when">{PINNED_NOTE[library.status(m.id)]}</span>{/if}
                  </a>
                </li>
              {/each}
            </ul>
          </section>
        {/if}
      {:else if section.id === 'watching'}
        {#if watching.length}
          <section class="stack tight" aria-labelledby="watching-h">
            <div class="row">
              <h2 id="watching-h">Currently watching</h2>
              <a class="small more" href="#/library?show=watching">See all</a>
            </div>
            <ul class="watching">
              {#each watching.slice(0, 4) as { movie: m, viewing: v } (m.id)}
                {@const next = nextOf(m, v)}
                <li>
                  <a href="#/movie/{m.id}">
                    <Poster movie={m} width="64px" />
                    <span class="what">
                      <span class="name">{m.title}</span>
                      <!-- No space before the blocks: a movie's row ends with its progress. -->
                      <span class="small muted">{progress(m, v, next)}</span>{#if next}<span class="small upnext"
                          >Next: {epText(epOfInfo(next))}{next.name ? ` · ${next.name}` : ''}{aired(next) ? '' : `, airs ${formatDate(next.airdate!)}`}</span
                        >{/if}
                    </span>
                  </a>{#if next && aired(next)}
                    <button
                      type="button"
                      class="btn small watched-next"
                      aria-label="Watched {epText(epOfInfo(next))} of “{m.title}” today"
                      onclick={() => watchedNext(m, next)}
                    >
                      <Icon name="checkCircle" size={16} /> Watched
                    </button>
                  {/if}
                </li>
              {/each}
            </ul>
          </section>
        {/if}
      {:else if section.id === 'goal'}
        <GoalCard year={+now.slice(0, 4)} />
      {:else if section.id === 'lately'}
        {#if lately.length}
          <section class="stack tight" aria-labelledby="lately-h">
            <div class="row">
              <h2 id="lately-h">Watched in the last 12 months</h2>
              <span class="small muted more">{countText(lately.map((w) => w.movie))}</span>
            </div>
            <ul class="recent lately">
              {#each latelyShown as w (w.movie.id)}
                <li>
                  <a href="#/movie/{w.movie.id}">
                    <Poster movie={w.movie} width="100%" />
                    <span class="small title">{w.movie.title}</span>
                    <span class="small muted when">{formatDate(w.date)}</span>
                  </a>
                </li>
              {/each}
            </ul>
            {#if lately.length > FIRST}
              <p class="flat">
                <button type="button" class="btn small" aria-expanded={showAll} onclick={() => (showAll = !showAll)}>
                  {showAll ? 'Show fewer' : `Show all ${lately.length}`}
                </button>
              </p>
            {/if}
          </section>
        {/if}
      {:else if section.id === 'stopped'}
        {#if stopped.length}
          <section class="stack tight" aria-labelledby="stopped-h">
            <div class="row">
              <h2 id="stopped-h">Didn’t finish</h2>
              <a class="small more" href="#/library?show=stopped">See all</a>
            </div>
            <ul class="watching">
              {#each stopped.slice(0, 4) as { movie: m, viewing: v } (m.id)}
                <li>
                  <a href="#/movie/{m.id}">
                    <Poster movie={m} width="64px" />
                    <span class="what">
                      <span class="name">{m.title}</span>
                      <span class="small muted">{stoppedLine(m, v)}</span>
                    </span>
                  </a>
                </li>
              {/each}
            </ul>
          </section>
        {/if}
      {:else if section.id === 'watchlist'}
        {#if picks.length}
          <section class="stack tight" aria-labelledby="picks-h">
            <div class="row">
              <h2 id="picks-h">From your watchlist</h2>
              <a class="small more" href="#/library?show=want">See all</a>
            </div>
            <ul class="recent">
              {#each picks as m (m.id)}
                <li>
                  <a href="#/movie/{m.id}">
                    <Poster movie={m} width="100%" />
                    <span class="small title">{m.title}</span>
                  </a>
                </li>
              {/each}
            </ul>
          </section>
        {/if}
      {:else if section.id === 'recent'}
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
      {:else if section.id === 'library'}
        <section class="card" aria-labelledby="lib-h">
          <h2 id="lib-h">Your library</h2>
          <ul class="counts">
            {#if library.hasShows}
              <li><a href="#/library?type=movie"><strong>{library.films.length}</strong> {library.films.length === 1 ? 'movie' : 'movies'}</a></li>
              <li>
                <a href="#/library?type=show"><strong>{library.movies.length - library.films.length}</strong> {library.movies.length - library.films.length === 1 ? 'TV show' : 'TV shows'}</a>
              </li>
            {:else}
              <li><a href="#/library"><strong>{library.movies.length}</strong> {library.movies.length === 1 ? 'movie' : 'movies'}</a></li>
            {/if}
            {#each COUNTS as c (c.status)}
              <li><a href={c.href}><strong>{count(c.status)}</strong> {c.label}</a></li>
            {/each}
          </ul>
        </section>
      {/if}
    {/each}
  {:else}
    <div class="card empty">
      <p><Icon name="film" size={32} /></p>
      <p>Your movies and TV shows will show here.</p>
      <p><a class="btn primary" href="#/add"><Icon name="plus" size={18} /> Add a movie</a></p>
    </div>
  {/if}
  <p class="small muted">{countText(library.movies)} saved on this device.</p>
</div>

<HomeCustomize open={customizing} onclose={() => (customizing = false)} />

<style>
  .page-head {
    justify-content: space-between;
    max-width: 760px;
  }

  .page-head h1 {
    margin-bottom: 0;
  }

  .page {
    max-width: 760px;
  }

  .with-icon {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
  }

  .with-icon :global(svg) {
    color: var(--accent);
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

  /* The card is the row: the link, and for a show its Watched button beside it. */
  .watching li {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    padding: 0.5rem;
  }

  @media (hover: hover) {
    .watching li:hover {
      border-color: var(--accent);
    }
  }

  .watching a {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 0.8rem;
    color: var(--text);
    text-decoration: none;
  }

  .watched-next {
    flex: none;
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

  .lately .when {
    margin-top: -0.25rem;
    white-space: nowrap;
  }

  .empty p {
    margin: 0 0 0.4rem;
  }

  .empty p:first-child {
    color: var(--accent);
  }
</style>
