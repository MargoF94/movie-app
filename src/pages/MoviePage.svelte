<script lang="ts">
  import Icon from '../components/Icon.svelte';
  import Poster from '../components/Poster.svelte';
  import StarRating, { ratingText } from '../components/StarRating.svelte';
  import StatusMenu from '../components/StatusMenu.svelte';
  import TextDialog from '../components/TextDialog.svelte';
  import BulkEdit from '../components/BulkEdit.svelte';
  import Seasons from '../components/Seasons.svelte';
  import ViewingDialog from '../components/ViewingDialog.svelte';
  import { countryName, languageName, PLACE_LABEL } from '../lib/constants';
  import { renderMarkdown } from '../lib/markdown';
  import { placeholderRgb } from '../lib/placeholder';
  import { knownPosterColour, pageTint, posterColour, styleOf, type PageTint } from '../lib/posterColour';
  import { posterSrc } from '../lib/posters';
  import { router } from '../lib/router.svelte';
  import { placeInSeries } from '../lib/series';
  import { isShow, kindWord, progressText, sizeText, yearsText } from '../lib/shows';
  import { library } from '../lib/store.svelte';
  import { toasts } from '../lib/toast.svelte';
  import type { Viewing } from '../lib/types';
  import { formatDate, formatMinutes, nowIso, today } from '../lib/util';
  import { editViewing, isFinished, isStopped, isWatching, rewatchIds, sortViewings, whereLine, type ViewingEdit } from '../lib/viewings';

  // A movie's page: its details, my rating, Log a viewing (one tap) and the status, every
  // viewing (edit, delete with Undo), my review and notes. A TV show's page is the same, with its
  // years, seasons and creators, and Start watching as the one tap (a show isn't seen in a day).
  let { id }: { id: string } = $props();

  const movie = $derived(library.movie(id));
  const person = (pid: string) => library.peopleById.get(pid);
  const peopleOf = (ids: string[]) => ids.map(person).filter((p) => !!p).map((p) => p!);
  const collection = $derived(movie?.collectionId ? library.collectionsById.get(movie.collectionId) : undefined);
  const genres = $derived((movie?.genreIds ?? []).map((g) => library.genresById.get(g)).filter((g) => !!g));
  const tags = $derived.by(() => {
    const byId = new Map(library.data.tags.filter((t) => !t.deleted).map((t) => [t.id, t]));
    return (movie?.tagIds ?? []).map((t) => byId.get(t)).filter((t) => !!t);
  });

  const show = $derived(isShow(movie));
  const facts = $derived(
    movie
      ? (show
          ? ['TV show', yearsText(movie), sizeText(movie), movie.runtimeMinutes ? `${formatMinutes(movie.runtimeMinutes)} an episode` : '']
          : [movie.year, movie.runtimeMinutes ? formatMinutes(movie.runtimeMinutes) : '']
        )
          .concat(movie.countries.map(countryName).join(', '))
          .filter(Boolean)
          .join(' · ')
      : '',
  );

  // ---- the page in its poster's colour, as Reading Log's book pages: a soft wash behind the top,
  // links and buttons in a shade of it. A drawn poster gives its own colour. ----
  const posterUrl = $derived(movie?.posterUrl);
  const movieTitle = $derived(movie?.title ?? '');
  let tint = $state<PageTint | null>(null);
  $effect(() => {
    const url = posterUrl;
    const title = movieTitle;
    // A drawn poster colours the wash only: its colours are muted on purpose.
    const drawn = () => (title ? pageTint(placeholderRgb(title), false) : null);
    if (!url) {
      tint = drawn();
      return;
    }
    // Worked out on an earlier visit: straight away, without waiting for the picture.
    const known = knownPosterColour(url);
    if (known !== undefined) {
      tint = known && pageTint(known);
      return;
    }
    tint = null;
    let cancelled = false;
    void posterColour(url, posterSrc).then((c) => {
      // Not loaded (offline, say): the poster is drawn instead, and so is its colour.
      if (!cancelled) tint = c === undefined ? drawn() : c && pageTint(c);
    });
    return () => {
      cancelled = true;
    };
  });

  // ---- its series: where it stands among the series' movies in the library ----
  const series = $derived(movie && collection ? placeInSeries(library.movies, movie) : undefined);
  /** The lists it's on, with its number on ranked ones. */
  const onLists = $derived(
    movie
      ? library.listsOf(movie.id).map((list) => {
          const at = library.listEntries(list).findIndex((e) => e.movieId === movie!.id);
          return { list, place: list.ranked && at >= 0 ? at + 1 : undefined };
        })
      : [],
  );
  let listsOpen = $state(false);
  const seriesLine = $derived.by(() => {
    if (!movie || !series) return '';
    const have = series.movies.length;
    const total = collection?.totalCount && collection.totalCount >= have ? collection.totalCount : undefined;
    return [
      movie.collectionNumber ? `Part ${movie.collectionNumber}` : '',
      total ? `${have} of ${total} in your library` : have === 1 ? 'The only one in your library' : `${have} in your library`,
    ]
      .filter(Boolean)
      .join(' · ');
  });

  // Only real web addresses become links (a backup file could hold anything).
  const wikipedia = $derived(movie?.wikipediaUrl && /^https:\/\/[a-z-]+\.(m\.)?wikipedia\.org\//.test(movie.wikipediaUrl) ? movie.wikipediaUrl : undefined);

  const links = $derived.by(() => {
    if (!movie) return [];
    const out: { label: string; href: string }[] = [];
    if (wikipedia) out.push({ label: 'Wikipedia', href: wikipedia });
    if (movie.wikidataId) out.push({ label: 'Wikidata', href: `https://www.wikidata.org/wiki/${movie.wikidataId}` });
    if (movie.imdbId) out.push({ label: 'IMDb', href: `https://www.imdb.com/title/${movie.imdbId}/` });
    if (movie.tmdbId) out.push({ label: 'TMDB', href: `https://www.themoviedb.org/movie/${movie.tmdbId}` });
    else if (movie.tmdbTvId) out.push({ label: 'TMDB', href: `https://www.themoviedb.org/tv/${movie.tmdbTvId}` });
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
    const got = isFinished(v) ? undefined : progressText(v, movie);
    if (!got) return day;
    return `${day}, ${isWatching(v) ? 'up to' : 'stopped at'} ${got}`;
  }


  async function saveViewing(v: Viewing, e: ViewingEdit) {
    const undo = await library.saveViewing(editViewing(v, e));
    toasts.show('Viewing saved.', 'info', undefined, { label: 'Undo', run: () => void undo() });
  }

  // ---- one tap: watched today, at the usual place; details can be added after. A show (not
  // watched in a day) starts today instead, and is finished the same way. ----
  const watchingNow = $derived(library.status(id) === 'watching');
  const startsShow = $derived(show && !watchingNow);
  const oneTap = $derived(
    watchingNow ? 'Finished it today' : !show ? 'Log a viewing' : library.status(id) === 'watched' ? 'Watch it again' : 'Start watching',
  );

  async function logToday() {
    if (!movie) return;
    const finishing = watchingNow;
    const starting = startsShow;
    const place = library.settings.place;
    const done = starting
      ? await library.setStatus(movie, 'watching', { date: today(), fields: place ? { place } : undefined })
      : await library.logToday(movie);
    if (!done) return;
    const loggedId = done.viewing?.id;
    const message = starting ? 'Marked as currently watching, from today.' : finishing ? 'Marked as watched today.' : 'Logged for today.';
    toasts.show(message, 'info', undefined, [
      {
        label: 'Add details',
        run: () => {
          const v = library.viewingsOf(id).find((x) => x.id === loggedId);
          if (v) editingViewing = v;
        },
      },
      { label: 'Undo', run: () => void done.undo() },
    ]);
  }

  // ---- my rating, favourite, review and notes ----
  async function rate(value: number | undefined) {
    if (!movie) return;
    const undo = await library.updateMovie(movie, { rating: value });
    if (value === undefined) toasts.show('Rating cleared.', 'info', undefined, { label: 'Undo', run: () => void undo() });
  }

  async function toggleFavorite() {
    if (!movie) return;
    const on = !movie.favorite;
    const undo = await library.updateMovie(movie, { favorite: on });
    toasts.show(on ? 'Added to your favourites.' : 'Taken off your favourites.', 'info', undefined, { label: 'Undo', run: () => void undo() });
  }

  /** Pinned movies sit at the top of Home, the newest pin first, until unpinned. */
  async function togglePin() {
    if (!movie) return;
    const pin = !movie.pinnedAt;
    const undo = await library.updateMovie(movie, { pinnedAt: pin ? nowIso() : undefined });
    toasts.show(pin ? 'Pinned to the top of Home.' : 'Unpinned from Home.', 'info', undefined, { label: 'Undo', run: () => void undo() });
  }

  let writing = $state<null | 'review' | 'notes'>(null);
  // A review with spoilers stays hidden until asked for, on every movie opened.
  let spoilersShown = $state<string | null>(null);

  async function saveText(kind: 'review' | 'notes', text: string, spoiler: boolean) {
    if (!movie) return;
    const had = kind === 'review' ? movie.review : movie.notes;
    const undo = await library.updateMovie(movie, kind === 'review' ? { review: text, reviewSpoiler: !!text && spoiler } : { notes: text });
    const what = kind === 'review' ? 'Review' : 'Notes';
    const done = text ? `${what} saved.` : had ? `${what} deleted.` : '';
    if (done) toasts.show(done, 'info', undefined, { label: 'Undo', run: () => void undo() });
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

<!-- People's names, each a link to their page. -->
{#snippet names(ids: string[])}
  {#each peopleOf(ids) as p, i (p.id)}{i ? ', ' : ''}<a href="#/person/{p.id}">{p.name}</a>{/each}
{/snippet}

{#if !movie}
  <h1>Not found</h1>
  <p>It may have been deleted, maybe on another device. <a href="#/library">Go to the library</a></p>
{:else}
  <div class="movie-page" class:tinted={tint?.vivid} style={tint ? styleOf(tint.vars) : undefined}>
    {#if tint}<div class="wash" aria-hidden="true"></div>{/if}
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
          {#if show && peopleOf(movie.creatorIds ?? []).length}
            <p class="flat small">Created by {@render names(movie.creatorIds ?? [])}</p>
          {:else if !show && peopleOf(movie.directorIds).length}
            <p class="flat small">Directed by {@render names(movie.directorIds)}</p>
          {/if}
          {#if genres.length || tags.length}
            <p class="flat chips">
              {#each genres as g (g!.id)}<a class="chip" href="#/library?genre={encodeURIComponent(g!.id)}" aria-label="Genre: {g!.name}">{g!.name}</a>{/each}
              {#each tags as t (t!.id)}<a class="chip tag" href="#/library?tag={encodeURIComponent(t!.id)}" aria-label="Tag: {t!.name}"><Icon name="tag" size={12} />{t!.name}</a>{/each}
            </p>
          {/if}
        </div>
      </header>

      <div class="rate">
        <span class="label" aria-hidden="true">Your rating</span>
        <div class="rate-row">
          <StarRating value={movie.rating} size={32} label="Your rating" onchange={rate} />
          {#if movie.rating}<span class="small muted" aria-hidden="true">{ratingText(movie.rating)}</span>{/if}
          <button
            type="button"
            class="btn icon ghost pin"
            class:on={!!movie.pinnedAt}
            aria-pressed={!!movie.pinnedAt}
            aria-label="Pin to Home"
            title={movie.pinnedAt ? 'Pinned to the top of Home' : 'Pin to the top of Home'}
            onclick={togglePin}
          >
            <Icon name="pin" size={24} filled={!!movie.pinnedAt} />
          </button>
          <button
            type="button"
            class="btn icon ghost fav"
            class:on={movie.favorite}
            aria-pressed={!!movie.favorite}
            aria-label="Favourite"
            title="Favourite"
            onclick={toggleFavorite}
          >
            <Icon name="heart" size={24} filled={!!movie.favorite} />
          </button>
        </div>
      </div>

      <div class="row">
        <button type="button" class="btn primary" onclick={logToday}>
          <Icon name={startsShow ? 'play' : 'checkCircle'} size={18} />
          {oneTap}
        </button>
        <StatusMenu {movie} />
      </div>

      {#if show}
        <Seasons {movie} />
      {/if}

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
                  {#if v.rating}<StarRating value={v.rating} size={14} />{/if}
                  {#if whereLine(v)}<span class="small">{whereLine(v)}</span>{/if}
                  {#if v.note}
                    <!-- eslint-disable-next-line svelte/no-at-html-tags -- cleaned by DOMPurify -->
                    <span class="small prose vnote">{@html renderMarkdown(v.note)}</span>
                  {/if}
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

      <section class="stack tight" aria-labelledby="review-h">
        <div class="head">
          <h2 id="review-h">Your review</h2>
          {#if movie.review}
            <button type="button" class="btn ghost small" onclick={() => (writing = 'review')}><Icon name="edit" size={16} /> Edit review</button>
          {/if}
        </div>
        {#if !movie.review}
          <p class="flat"><button type="button" class="btn" onclick={() => (writing = 'review')}><Icon name="edit" size={18} /> Write a review</button></p>
        {:else if movie.reviewSpoiler && spoilersShown !== movie.id}
          <p class="flat hidden-review">
            <span class="small muted">This review has spoilers.</span>
            <button type="button" class="btn small" onclick={() => (spoilersShown = movie!.id)}>Show review</button>
          </p>
        {:else}
          <!-- eslint-disable-next-line svelte/no-at-html-tags -- cleaned by DOMPurify -->
          <div class="prose">{@html renderMarkdown(movie.review)}</div>
        {/if}
      </section>

      <section class="stack tight" aria-labelledby="notes-h">
        <div class="head">
          <h2 id="notes-h">Notes</h2>
          <button type="button" class="btn ghost small" onclick={() => (writing = 'notes')}>
            <Icon name={movie.notes ? 'edit' : 'plus'} size={16} />
            {movie.notes ? 'Edit notes' : 'Add notes'}
          </button>
        </div>
        {#if movie.notes}
          <!-- eslint-disable-next-line svelte/no-at-html-tags -- cleaned by DOMPurify -->
          <div class="prose">{@html renderMarkdown(movie.notes)}</div>
        {:else}
          <p class="flat small muted">Private notes, just for you: where you heard of it, what to look out for.</p>
        {/if}
      </section>

      <section class="stack tight" aria-labelledby="lists-h">
        <div class="head">
          <h2 id="lists-h">Lists</h2>
          {#if onLists.length}
            <button type="button" class="btn ghost small" onclick={() => (listsOpen = true)}><Icon name="edit" size={16} /> Change lists</button>
          {/if}
        </div>
        {#if onLists.length}
          <p class="flat row">
            {#each onLists as l (l.list.id)}
              <a class="btn small" href="#/list/{l.list.id}"><Icon name="list" size={16} /> {l.list.name}{#if l.place}<span class="muted">· No. {l.place}</span>{/if}</a>
            {/each}
          </p>
        {:else}
          <p class="flat"><button type="button" class="btn" onclick={() => (listsOpen = true)}><Icon name="plus" size={18} /> Add to a list</button></p>
        {/if}
      </section>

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
                  <a class="person" href="#/person/{p.id}">
                    <span class="name">{p.name}</span>
                    {#if p.altNames[0]}<span class="small muted">{p.altNames[0]}</span>{/if}
                    {#if c.character}<span class="small muted">as {c.character}</span>{/if}
                  </a>
                </li>
              {/if}
            {/each}
          </ul>
        </section>
      {/if}

      {#if movie.directorIds.length || movie.writerIds.length || movie.creatorIds?.length}
        <section class="stack tight" aria-labelledby="crew-h">
          <h2 id="crew-h">Crew</h2>
          <dl class="crew">
            {#if peopleOf(movie.creatorIds ?? []).length}<dt>Created by</dt><dd>{@render names(movie.creatorIds ?? [])}</dd>{/if}
            {#if peopleOf(movie.directorIds).length}<dt>Directed by</dt><dd>{@render names(movie.directorIds)}</dd>{/if}
            {#if peopleOf(movie.writerIds).length}<dt>Written by</dt><dd>{@render names(movie.writerIds)}</dd>{/if}
            {#if movie.languages.length}<dt>Languages</dt><dd>{movie.languages.map(languageName).join(', ')}</dd>{/if}
          </dl>
        </section>
      {/if}

      {#if collection && series}
        <section class="stack tight" aria-labelledby="series-h">
          <h2 id="series-h">Series</h2>
          <p class="flat">
            <a class="series-name" href="#/series/{collection.id}">{collection.name}</a><br /><span class="small muted">{seriesLine}</span>
          </p>
          {#if series.previous || series.next}
            <div class="neighbours">
              {#each [{ m: series.previous, label: 'Previous' }, { m: series.next, label: 'Next' }] as n (n.label)}
                {#if n.m}
                  <a
                    class="neighbour"
                    class:next={n.label === 'Next'}
                    href="#/movie/{n.m.id}"
                    aria-label="{n.label}: {n.m.title}{n.m.year ? ` (${yearsText(n.m)})` : ''}"
                  >
                    <Poster movie={n.m} width={48} />
                    <span class="ntext">
                      <span class="small muted">{n.label}</span>
                      <strong>{n.m.title}</strong>
                      {#if n.m.year}<span class="small muted">{yearsText(n.m)}</span>{/if}
                    </span>
                  </a>
                {/if}
              {/each}
            </div>
          {/if}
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

      <div class="row manage">
        <a class="btn" href="#/movie/{movie.id}/edit"><Icon name="edit" size={18} /> Edit details</a>
        <button type="button" class="btn ghost danger" onclick={remove}><Icon name="trash" size={18} /> Delete {kindWord(movie)}</button>
      </div>
    </article>

    <BulkEdit kind={listsOpen ? 'lists' : null} ids={[movie.id]} onclose={() => (listsOpen = false)} />

    <TextDialog
      open={writing !== null}
      title={writing === 'notes' ? 'Notes' : 'Your review'}
      label={writing === 'notes' ? 'Notes' : 'Review'}
      value={(writing === 'notes' ? movie.notes : movie.review) ?? ''}
      spoiler={writing === 'review' ? !!movie.reviewSpoiler : undefined}
      onclose={() => (writing = null)}
      onsave={(text, spoiler) => {
        const kind = writing;
        writing = null;
        if (kind) void saveText(kind, text, spoiler);
      }}
    />

    <ViewingDialog
      open={editingViewing !== null}
      mode="edit"
      viewing={editingViewing ?? undefined}
      runtime={movie.runtimeMinutes}
      show={show ? movie : undefined}
      movieTitle={movie.title}
      onclose={() => (editingViewing = null)}
      onsave={(f) => {
        const v = editingViewing;
        editingViewing = null;
        if (v) void saveViewing(v, f);
      }}
    />
  </div>
{/if}

<style>
  /* The poster's colour (lib/posterColour.ts gives light and dark versions; the theme picks). */
  .movie-page {
    --wash-top: var(--wash-top-l);
    --wash-middle: var(--wash-middle-l);
  }

  .movie-page.tinted {
    --accent: var(--poster-accent-l);
    --accent-soft: var(--poster-accent-soft-l);
  }

  @media (prefers-color-scheme: dark) {
    :global(:root:not([data-theme='light'])) .movie-page {
      --wash-top: var(--wash-top-d);
      --wash-middle: var(--wash-middle-d);
    }

    :global(:root:not([data-theme='light'])) .movie-page.tinted {
      --accent: var(--poster-accent-d);
      --accent-soft: var(--poster-accent-soft-d);
    }
  }

  :global(:root[data-theme='dark']) .movie-page {
    --wash-top: var(--wash-top-d);
    --wash-middle: var(--wash-middle-d);
  }

  :global(:root[data-theme='dark']) .movie-page.tinted {
    --accent: var(--poster-accent-d);
    --accent-soft: var(--poster-accent-soft-d);
  }

  /* Behind everything, across the top of the window (the first screen), scrolling with the page.
     Nothing around the page is positioned, so it spans the whole window; the side menu and the
     strip behind the phone's clock keep their own colours over it. */
  .wash {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 100vh;
    z-index: -1;
    pointer-events: none;
    background: linear-gradient(to bottom, var(--wash-top) 0, var(--wash-middle) 55%, transparent 100%);
    animation: wash-in 0.6s ease-out;
  }

  @keyframes wash-in {
    from {
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .wash {
      animation: none;
    }
  }

  .page {
    max-width: 760px;
  }

  /* The series' name opens its page: a full line to tap. */
  .series-name {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    font-weight: 600;
    overflow-wrap: anywhere;
  }

  /* Previous and next in the series: one under the other on phones; side by side on wider
     screens, with Next on the right even alone. */
  .neighbours {
    display: grid;
    gap: 0.5rem;
  }

  .neighbour {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    padding: 0.5rem;
    min-width: 0;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface);
    color: var(--text);
    text-decoration: none;
  }

  @media (min-width: 600px) {
    .neighbours {
      grid-template-columns: 1fr 1fr;
      gap: 0.75rem;
    }

    .neighbour.next {
      grid-column: 2;
      flex-direction: row-reverse;
      text-align: right;
    }
  }

  .neighbour :global(.poster) {
    flex: none;
  }

  .ntext {
    display: flex;
    flex-direction: column;
    min-width: 0;
    line-height: 1.3;
    overflow-wrap: anywhere;
  }

  .ntext strong {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
  }

  @media (hover: hover) {
    .neighbour:hover {
      background: var(--surface-2);
    }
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

  .rate {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
  }

  .rate-row {
    display: flex;
    align-items: center;
    gap: 0.75rem;
  }

  .pin {
    margin-left: auto;
    color: var(--text-2);
  }

  .fav {
    color: var(--text-2);
  }

  .pin.on {
    color: var(--accent);
  }

  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  .hidden-review {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.5rem 0.75rem;
  }

  .fav.on {
    color: var(--danger);
  }

  .manage {
    border-top: 1px solid var(--border);
    padding-top: 1rem;
  }

  .vnote :global(p) {
    margin: 0.15rem 0;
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
    align-items: flex-start;
    gap: 0.6rem;
    padding: 0.3rem 0;
    border-bottom: 1px solid var(--border);
  }

  /* In line with the first line of text; the buttons are 44 px tall. */
  .vicon {
    color: var(--text-2);
    display: flex;
    padding-top: 0.6rem;
  }


  .vicon.ok {
    color: var(--ok);
  }

  .what {
    padding: 0.55rem 0 0.4rem;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.1rem;
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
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

  /* Each name opens the person's page; the whole entry is the link, at least 44 px tall. */
  .person {
    display: flex;
    flex-direction: column;
    justify-content: center;
    min-height: 44px;
    padding: 0.2rem 0;
    color: inherit;
    text-decoration: none;
  }

  .person .name {
    color: var(--accent);
    font-weight: 500;
  }

  .person:hover .name {
    text-decoration: underline;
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

  a.chip:hover {
    color: var(--accent);
  }

  .chip.tag {
    background: none;
    border: 1px solid var(--border);
    color: var(--text-2);
  }
</style>
