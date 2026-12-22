<script lang="ts">
  import Icon from '../components/Icon.svelte';
  import Poster from '../components/Poster.svelte';
  import StatusMenu from '../components/StatusMenu.svelte';
  import ViewingDialog from '../components/ViewingDialog.svelte';
  import { countryName, languageName } from '../lib/constants';
  import { renderMarkdown } from '../lib/markdown';
  import { router } from '../lib/router.svelte';
  import { library } from '../lib/store.svelte';
  import { toasts } from '../lib/toast.svelte';
  import type { Viewing, ViewingOutcome } from '../lib/types';
  import { formatDate, formatMinutes } from '../lib/util';
  import { isFinished, isStopped, isWatching, rewatchIds, sortViewings } from '../lib/viewings';

  // A movie's page, simple for now: what was added, with its details to check and edit. Logging
  // viewings, ratings and reviews come with the next step.
  let { id }: { id: string } = $props();

  const movie = $derived(library.movie(id));
  const person = (pid: string) => library.peopleById.get(pid);
  const peopleNames = (ids: string[]) =>
    ids
      .map(person)
      .filter((p) => !!p)
      .map((p) => p!.name)
      .join(', ');
  const collection = $derived(movie?.collectionId ? library.collectionsById.get(movie.collectionId) : undefined);
  const genres = $derived((movie?.genreIds ?? []).map((g) => library.genresById.get(g)).filter((g) => !!g));

  const facts = $derived(
    movie
      ? [movie.year, movie.runtimeMinutes ? formatMinutes(movie.runtimeMinutes) : '', movie.countries.map(countryName).join(', ')]
          .filter(Boolean)
          .join(' · ')
      : '',
  );

  // Only real web addresses become links (a backup file could hold anything).
  const wikipedia = $derived(movie?.wikipediaUrl && /^https:\/\/[a-z-]+\.(m\.)?wikipedia\.org\//.test(movie.wikipediaUrl) ? movie.wikipediaUrl : undefined);

  const links = $derived.by(() => {
    if (!movie) return [];
    const out: { label: string; href: string }[] = [];
    if (wikipedia) out.push({ label: 'Wikipedia', href: wikipedia });
    if (movie.wikidataId) out.push({ label: 'Wikidata', href: `https://www.wikidata.org/wiki/${movie.wikidataId}` });
    if (movie.imdbId) out.push({ label: 'IMDb', href: `https://www.imdb.com/title/${movie.imdbId}/` });
    if (movie.tmdbId) out.push({ label: 'TMDB', href: `https://www.themoviedb.org/movie/${movie.tmdbId}` });
    if (movie.letterboxdUrl?.startsWith('https://letterboxd.com/')) out.push({ label: 'Letterboxd', href: movie.letterboxdUrl });
    return out;
  });

  // ---- viewings: newest first, each to edit or delete ----
  const viewings = $derived(sortViewings(library.viewingsOf(id)).reverse());
  const rewatches = $derived(rewatchIds(library.viewingsOf(id)));
  let editingViewing = $state<Viewing | null>(null);

  const what = (v: Viewing) => (isWatching(v) ? 'Currently watching' : isStopped(v) ? 'Didn’t finish' : 'Watched');
  function when(v: Viewing): string {
    const day = v.date ? (isWatching(v) ? `Since ${formatDate(v.date)}` : formatDate(v.date)) : 'Day not known';
    const got = v.stoppedAtMinutes;
    if (got === undefined || isFinished(v)) return day;
    return `${day}, ${isWatching(v) ? 'up to' : 'stopped at'} ${got} min`;
  }

  async function saveViewing(v: Viewing, f: { outcome?: ViewingOutcome; date?: string; minutes?: number }) {
    const { outcome: _o, stoppedAtMinutes: _m, date: _d, ...rest } = v;
    const next: Viewing = {
      ...rest,
      ...(f.date ? { date: f.date } : {}),
      ...(f.outcome ? { outcome: f.outcome } : {}),
      ...(f.outcome && f.minutes !== undefined ? { stoppedAtMinutes: f.minutes } : {}),
    };
    const undo = await library.saveViewing(next);
    toasts.show('Viewing saved.', 'info', undefined, { label: 'Undo', run: () => void undo() });
  }

  async function deleteViewing(v: Viewing) {
    const undo = await library.deleteViewing(v);
    toasts.show('Viewing deleted.', 'info', undefined, { label: 'Undo', run: () => void undo() });
  }

  async function remove() {
    if (!movie) return;
    if (!confirm(`Delete “${movie.title}” from your library? Its viewings go too.`)) return;
    const title = movie.title;
    const undo = await library.deleteMovie(movie);
    router.go('/library');
    toasts.show(`Deleted “${title}”.`, 'info', undefined, { label: 'Undo', run: () => void undo() });
  }
</script>

{#if !movie}
  <h1>Movie not found</h1>
  <p>It may have been deleted, maybe on another device. <a href="#/library">Go to the library</a></p>
{:else}
  <article class="stack page">
    <header class="top">
      <Poster {movie} width="clamp(110px, 32vw, 220px)" eager />
      <div class="info">
        <h1>{movie.title}</h1>
        {#if movie.originalTitle}
          <p class="flat orig" lang={movie.originalLanguage}>{movie.originalTitle}</p>
        {/if}
        {#if movie.titleReading}<p class="flat small muted">{movie.titleReading}</p>{/if}
        {#if facts}<p class="flat small muted">{facts}</p>{/if}
        {#if movie.directorIds.length}<p class="flat small">Directed by {peopleNames(movie.directorIds)}</p>{/if}
        {#if genres.length}
          <p class="flat chips">{#each genres as g (g!.id)}<span class="chip">{g!.name}</span>{/each}</p>
        {/if}
      </div>
    </header>

    <div class="row">
      <StatusMenu {movie} />
      <a class="btn" href="#/movie/{movie.id}/edit"><Icon name="edit" size={18} /> Edit details</a>
      <button type="button" class="btn ghost danger" onclick={remove}><Icon name="trash" size={18} /> Delete</button>
    </div>

    {#if viewings.length}
      <section class="stack tight" aria-labelledby="viewings-h">
        <h2 id="viewings-h">Your viewings</h2>
        <ul class="viewings">
          {#each viewings as v (v.id)}
            <li>
              <span class="vicon" class:ok={isFinished(v)}>
                <Icon name={isWatching(v) ? 'play' : isStopped(v) ? 'stop' : 'checkCircle'} size={20} />
              </span>
              <span class="what">
                <span>{what(v)}{rewatches.has(v.id) ? ' (rewatch)' : ''}</span>
                <span class="small muted">{when(v)}</span>
              </span>
              <button type="button" class="btn ghost icon" aria-label="Edit viewing: {what(v)}, {when(v)}" onclick={() => (editingViewing = v)}>
                <Icon name="edit" size={18} />
              </button>
              <button type="button" class="btn ghost icon" aria-label="Delete viewing: {what(v)}, {when(v)}" onclick={() => deleteViewing(v)}>
                <Icon name="trash" size={18} />
              </button>
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    <p class="card small muted soon">Ratings, reviews, and where and with whom you watched come in the next update.</p>

    {#if movie.overview}
      <section class="stack tight" aria-labelledby="about-h">
        <h2 id="about-h">About</h2>
        <!-- eslint-disable-next-line svelte/no-at-html-tags -- cleaned by DOMPurify -->
        <div class="prose">{@html renderMarkdown(movie.overview)}</div>
        {#if movie.overviewSource === 'wikipedia' && wikipedia}
          <p class="flat small muted">
            From <a href={wikipedia} target="_blank" rel="noopener noreferrer">Wikipedia</a>, under
            <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener noreferrer">CC BY-SA 4.0</a>
          </p>
        {/if}
      </section>
    {/if}

    {#if movie.cast.length}
      <section class="stack tight" aria-labelledby="cast-h">
        <h2 id="cast-h">Cast</h2>
        <ul class="people">
          {#each movie.cast as c (c.personId)}
            {@const p = person(c.personId)}
            {#if p}
              <li>
                <span>{p.name}</span>
                {#if p.altNames[0]}<span class="small muted">{p.altNames[0]}</span>{/if}
                {#if c.character}<span class="small muted">as {c.character}</span>{/if}
              </li>
            {/if}
          {/each}
        </ul>
      </section>
    {/if}

    {#if movie.directorIds.length || movie.writerIds.length}
      <section class="stack tight" aria-labelledby="crew-h">
        <h2 id="crew-h">Crew</h2>
        <dl class="crew">
          {#if movie.directorIds.length}<dt>Directed by</dt><dd>{peopleNames(movie.directorIds)}</dd>{/if}
          {#if movie.writerIds.length}<dt>Written by</dt><dd>{peopleNames(movie.writerIds)}</dd>{/if}
          {#if movie.languages.length}<dt>Languages</dt><dd>{movie.languages.map(languageName).join(', ')}</dd>{/if}
          {#if collection}
            <dt>Series</dt>
            <dd>{collection.name}{movie.collectionNumber ? `, part ${movie.collectionNumber}` : ''}</dd>
          {/if}
        </dl>
      </section>
    {/if}

    {#if links.length}
      <section class="stack tight" aria-labelledby="links-h">
        <h2 id="links-h">Elsewhere</h2>
        <p class="flat row">
          {#each links as l (l.label)}
            <a class="btn small" href={l.href} target="_blank" rel="noopener noreferrer">{l.label} <Icon name="external" size={14} /></a>
          {/each}
        </p>
      </section>
    {/if}
  </article>

  <ViewingDialog
    open={editingViewing !== null}
    mode="edit"
    viewing={editingViewing ?? undefined}
    runtime={movie.runtimeMinutes}
    movieTitle={movie.title}
    onclose={() => (editingViewing = null)}
    onsave={(f) => {
      const v = editingViewing;
      editingViewing = null;
      if (v) void saveViewing(v, f);
    }}
  />
{/if}

<style>
  .page {
    max-width: 760px;
  }

  .top {
    display: flex;
    gap: 1rem;
    align-items: flex-start;
  }

  .info {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .info h1 {
    margin: 0;
    font-size: clamp(1.4rem, 5vw, 2rem);
    line-height: 1.15;
  }

  .orig {
    color: var(--text-2);
    font-size: 1.05rem;
  }


  .flat {
    margin: 0;
  }

  .soon {
    margin: 0;
  }

  .viewings {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    border-top: 1px solid var(--border);
  }

  .viewings li {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    padding: 0.3rem 0;
    border-bottom: 1px solid var(--border);
  }

  .vicon {
    color: var(--text-2);
    display: flex;
  }

  .vicon.ok {
    color: var(--ok);
  }

  .what {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-width: 0;
  }

  .tight {
    gap: 0.5rem;
  }

  h2 {
    margin: 0.5rem 0 0;
    font-size: 1.1rem;
  }

  .people {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.5rem 1rem;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 220px), 1fr));
  }

  .people li {
    display: flex;
    flex-direction: column;
  }

  .crew {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 0.35rem 1rem;
    margin: 0;
  }

  .crew dt {
    color: var(--text-2);
    font-size: 0.9rem;
  }

  .crew dd {
    margin: 0;
  }
</style>
