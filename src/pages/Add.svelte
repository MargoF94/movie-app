<script module lang="ts">
  import type { Candidate, LinkResult } from '../lib/wikidata';

  // The last search, so coming back to Add (after opening a movie) shows it again.
  let last: { query: string; results: Candidate[]; message: string; keep: LinkResult['keep'] } = {
    query: '',
    results: [],
    message: '',
    keep: {},
  };
</script>

<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import AddAs from '../components/AddAs.svelte';
  import Icon from '../components/Icon.svelte';
  import Poster from '../components/Poster.svelte';
  import { addedMessage, findDuplicate, recordsFromDetails } from '../lib/adding';
  import { clipLink, isTmdbPage, titleFromPage } from '../lib/bookmarklet';
  import { countryName, STATUS_LABEL } from '../lib/constants';
  import { isDay } from '../lib/diary';
  import { router } from '../lib/router.svelte';
  import { library } from '../lib/store.svelte';
  import { sync } from '../lib/sync.svelte';
  import { toasts } from '../lib/toast.svelte';
  import { sizeText, yearsText } from '../lib/shows';
  import { formatDate, formatMinutes, nowIso, plural, today } from '../lib/util';
  import type { StatusDetails } from '../lib/viewings';
  import { fetchMovie, LookupError, lookupLink, parseLink, searchMovies, type MovieDetails } from '../lib/wikidata';

  // Adding a movie or TV show: search Wikidata by title, or paste a link; choose a result to see its
  // details, then add it as Watched, Currently watching or Want to watch. Anything not there can be
  // typed in.
  let query = $state(last.query);
  let results = $state.raw<Candidate[]>(last.results);
  let message = $state(last.message);
  let keep = $state.raw<LinkResult['keep']>(last.keep);
  let busy = $state(false);

  let chosen = $state.raw<Candidate | null>(null);
  let details = $state.raw<MovieDetails | null>(null);
  let detailsError = $state('');
  let loadingDetails = $state(false);
  let saving = $state(false);

  let online = $state(typeof navigator === 'undefined' ? true : navigator.onLine);
  onMount(() => {
    const update = () => (online = navigator.onLine);
    addEventListener('online', update);
    addEventListener('offline', update);
    return () => {
      removeEventListener('online', update);
      removeEventListener('offline', update);
    };
  });

  let previewHeading: HTMLElement | undefined = $state();
  let resultsHeading: HTMLElement | undefined = $state();

  function remember() {
    last = { query, results, message, keep };
  }

  // Opened from a person's page (#/add?wd=Q…&title=…&year=…): straight to that movie's details.
  const wanted = $derived(router.route.query.get('wd') ?? '');
  let fromPerson = $state(false);
  $effect(() => {
    const wd = wanted;
    if (!/^Q\d+$/.test(wd)) return;
    untrack(() => {
      const q = router.route.query;
      const year = Number(q.get('year')) || undefined;
      results = [];
      message = '';
      keep = {};
      fromPerson = true;
      void choose({ wikidataId: wd, title: q.get('title') ?? '', year });
    });
  });

  // Opened by the "Add to Movie Log" bookmark (#/add?url=…&title=…): look up the page it was used
  // on. This only shows the movie: adding still takes a tap, since any site could open this address.
  // The address keeps it until you search for something else, so a reloaded tab finds it again.
  const clipUrl = $derived(clipLink(router.route.query.get('url')));
  let fromClip = $state(false);
  $effect(() => {
    const url = clipUrl;
    if (!url) return;
    untrack(() => {
      fromClip = true;
      query = url;
      void search(undefined, titleFromPage(router.route.query.get('title')));
    });
  });

  // Opened from the diary (#/add?on=2026-12-20&q=…): Watched starts on that day, and what was
  // typed in the diary's finder is searched for straight away.
  const on = $derived.by(() => {
    const d = router.route.query.get('on');
    return isDay(d) && d <= today() ? d : undefined;
  });
  const typedInDiary = $derived(router.route.query.get('q')?.trim() ?? '');
  $effect(() => {
    const q = typedInDiary;
    if (!q) return;
    untrack(() => {
      query = q;
      void search();
    });
  });
  const typeItIn = $derived(on ? `#/add/new?on=${on}` : '#/add/new');

  /** `e` is your own search; without it, the bookmark's (with the page's title, `pageTitle`). */
  async function search(e?: Event, pageTitle?: string) {
    e?.preventDefault();
    const q = query.trim();
    if (!q || busy) return;
    if (!navigator.onLine) {
      message = 'You’re offline. Searching needs the internet; you can type it in instead.';
      return;
    }
    busy = true;
    message = '';
    results = [];
    keep = {};
    chosen = null;
    details = null;
    if (e && (fromPerson || fromClip || typedInDiary)) {
      fromPerson = false;
      fromClip = false;
      router.setQuery({ wd: undefined, title: undefined, year: undefined, url: undefined, q: undefined });
    }
    try {
      const ref = parseLink(q);
      if (!ref && pageTitle !== undefined) {
        // The bookmark was used on a page that isn't a movie link Movie Log knows.
        if (isTmdbPage(q)) {
          message = 'That TMDB page isn’t a movie or a TV show. Open one’s page on TMDB, then use the bookmark again.';
        } else if (pageTitle) {
          query = pageTitle;
          results = await searchMovies(pageTitle);
          message = results.length
            ? `These match the page’s title (“${pageTitle}”).`
            : `Nothing matches the page’s title (“${pageTitle}”). Try other words, or type it in.`;
        } else {
          message = 'That page isn’t a link to a movie or TV show that Movie Log knows. Search by title, or type it in.';
        }
      } else if (ref) {
        const found = await lookupLink(ref, pageTitle || undefined);
        results = found.results;
        keep = found.keep;
        message = found.message ?? (found.results.length ? '' : 'Nothing found for that link.');
        // A link to one movie: straight to its details.
        if (found.results.length === 1 && !found.searchedFor) {
          remember();
          await choose(found.results[0]);
          return;
        }
      } else {
        results = await searchMovies(q);
        if (!results.length) message = 'Nothing found. Try fewer words or the original title, or type it in.';
      }
    } catch (err) {
      message = err instanceof LookupError ? err.message : 'Something went wrong while searching. Try again.';
    } finally {
      busy = false;
      remember();
    }
  }

  async function choose(c: Candidate) {
    chosen = c;
    details = null;
    detailsError = '';
    loadingDetails = true;
    await tick();
    previewHeading?.focus();
    try {
      details = await fetchMovie(c.wikidataId, library.settings.region);
    } catch (err) {
      detailsError = err instanceof LookupError ? err.message : 'Couldn’t get the details. Try again.';
    } finally {
      loadingDetails = false;
    }
  }

  async function backToResults() {
    chosen = null;
    details = null;
    await tick();
    resultsHeading?.focus();
  }

  const inLibrary = (c: Candidate) =>
    findDuplicate(library.movies, { wikidataId: c.wikidataId, kind: c.kind, title: c.title, year: c.year });

  const existing = $derived(
    details
      ? findDuplicate(library.movies, {
          wikidataId: details.wikidataId,
          kind: details.kind,
          tmdbId: details.tmdbId,
          tmdbTvId: details.tmdbTvId,
          imdbId: details.imdbId,
          title: details.title,
          originalTitle: details.originalTitle,
          year: details.year,
        })
      : chosen
        ? findDuplicate(library.movies, { wikidataId: chosen.wikidataId })
        : undefined,
  );

  async function add(status: 'want' | 'watching' | 'watched', when: StatusDetails) {
    if (!details || saving) return;
    saving = true;
    try {
      // People and series may already have come from another device: use their latest copy.
      await sync.fresh();
      if (existing) return;
      const records = recordsFromDetails(details, library.data, { now: nowIso(), watchlist: status === 'want', keep });
      await library.addRecords(records);
      if (status !== 'want') await library.setStatus(records.movie, status, when);
      const { id, title } = records.movie;
      toasts.show(addedMessage(title, status, when), 'info', undefined, {
        label: 'Open',
        run: () => router.go(`/movie/${id}`),
      });
    } catch (err) {
      toasts.show(err instanceof Error ? err.message : 'Couldn’t add it. Try again.', 'error');
    } finally {
      saving = false;
    }
  }

  const names = (list: { name: string }[]) => list.map((p) => p.name).join(', ');
</script>


<h1>Add a movie or TV show</h1>

<div class="stack page">
  {#if !online}
    <p class="card small offline" role="status">
      <Icon name="alert" size={18} /> You’re offline. Searching needs the internet, but you can type a movie or show in.
    </p>
  {/if}

  <form class="card search" role="search" onsubmit={search}>
    <label class="field grow">
      <span>Title or link</span>
      <input
        bind:value={query}
        type="search"
        placeholder="Title, or a Wikipedia, IMDb, Letterboxd or TMDB link"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        enterkeyhint="search"
      />
    </label>
    <button class="btn primary" disabled={busy || !query.trim()}>
      <Icon name="search" size={18} />
      {busy ? 'Searching…' : 'Search'}
    </button>
  </form>

  <p class="small muted hint">
    Titles in any language work, with the year to narrow it (“Brother 1997”). Can’t find it?
    <a href={typeItIn}>Type it in</a>.
  </p>

  {#if on}
    <p class="card small note">
      <Icon name="diary" size={18} />
      <span>For your diary: find the movie, then choose <strong>Watched</strong>. It’s logged on {formatDate(on)}. <a href="#/diary?d={on}">Back to the diary</a></span>
    </p>
  {/if}

  {#if fromClip && sync.settled && !sync.config}
    <p class="card small note">
      <Icon name="cloudOff" size={18} />
      <span>
        Sync isn’t connected in this browser, so what you add here stays here. To get it in Movie Log on your
        Home Screen, connect sync in this browser too: <a href="#/settings">Settings → Sync</a>.
      </span>
    </p>
  {/if}

  {#if message}<p class="flat msg" role="status">{message}</p>{/if}

  {#if chosen}
    <section class="card preview" aria-labelledby="preview-h">
      {#if results.length > 1}
        <button type="button" class="btn ghost small back" onclick={backToResults}>
          <Icon name="back" size={18} /> Back to results
        </button>
      {:else if fromPerson}
        <button type="button" class="btn ghost small back" onclick={() => router.back('/add')}>
          <Icon name="back" size={18} /> Back
        </button>
      {/if}
      <div class="top">
        <Poster movie={{ title: details?.title ?? chosen.title, year: details?.year ?? chosen.year, posterUrl: details?.posterUrl, kind: details ? details.kind : chosen.kind }} width="clamp(96px, 30vw, 160px)" eager />
        <div class="info">
          <h2 id="preview-h" tabindex="-1" bind:this={previewHeading}>{details?.title ?? chosen.title}</h2>
          {#if details?.originalTitle}<p class="flat orig">{details.originalTitle}</p>{/if}
          {#if details}
            <p class="flat small muted">
              {(details.kind === 'show'
                ? ['TV show', yearsText(details), sizeText(details), details.runtimeMinutes ? `${formatMinutes(details.runtimeMinutes)} an episode` : '']
                : [details.year, details.runtimeMinutes ? formatMinutes(details.runtimeMinutes) : '']
              )
                .concat(details.countries.map(countryName).join(', '))
                .filter(Boolean)
                .join(' · ')}
            </p>
            {#if details.kind === 'show' && details.creators.length}
              <p class="flat small">Created by {names(details.creators)}</p>
            {:else if details.kind !== 'show' && details.directors.length}
              <p class="flat small">Directed by {names(details.directors)}</p>
            {/if}
            {#if details.genres.length}
              <p class="flat chips">{#each details.genres as g (g.id)}<span class="chip">{g.name}</span>{/each}</p>
            {/if}
          {:else if chosen.description}
            <p class="flat small muted">{chosen.description}</p>
          {/if}
        </div>
      </div>

      {#if loadingDetails}
        <p class="flat small muted" role="status">Getting the details…</p>
      {:else if detailsError}
        <p class="flat error" role="alert">{detailsError}</p>
        <div class="row">
          <button type="button" class="btn" onclick={() => chosen && choose(chosen)}>Try again</button>
          <a class="btn ghost" href={typeItIn}>Type it in</a>
        </div>
      {:else if details}
        {#if details.overview}
          <div class="overview">
            <p class="flat clamp">{details.overview}</p>
            <p class="flat small muted">From <a href={details.wikipediaUrl} target="_blank" rel="noopener noreferrer">Wikipedia</a></p>
          </div>
        {/if}
        {#if details.cast.length}
          <p class="flat small"><span class="muted">With</span> {details.cast.slice(0, 4).map((c) => c.person.name).join(', ')}</p>
        {/if}
        {#if existing}
          {@const status = library.status(existing.id)}
          <div class="row">
            <span class="have">
              <Icon name="check" size={18} /> In your library{status === 'none' ? '' : `: ${STATUS_LABEL[status].toLowerCase()}`}
            </span>
            <a class="btn primary" href="#/movie/{existing.id}">Open</a>
          </div>
        {:else}
          <AddAs movieTitle={details.title} runtime={details.runtimeMinutes} show={details.kind === 'show' ? details : undefined} date={on} disabled={saving} onadd={add} />
        {/if}
      {/if}
    </section>
  {:else if results.length}
    <section aria-labelledby="results-h">
      <h2 id="results-h" class="visually-hidden" tabindex="-1" bind:this={resultsHeading}>{plural(results.length, 'result')}</h2>
      <p class="visually-hidden" role="status">{plural(results.length, 'result')}</p>
      <ul class="results">
        {#each results as r (r.wikidataId)}
          {@const have = inLibrary(r)}
          <li>
            <button type="button" class="result" onclick={() => choose(r)}>
              {#if r.thumbnail}
                <img src={r.thumbnail} alt="" loading="lazy" />
              {:else}
                <span class="noimg"><Icon name={r.kind === 'show' ? 'tv' : 'film'} size={18} /></span>
              {/if}
              <span class="text">
                <strong>{r.title}</strong>
                {#if r.kind === 'show'}<span class="small kind"><Icon name="tv" size={14} /> TV show</span>{/if}
                {#if r.otherTitle}<span class="small">{r.otherTitle}</span>{/if}
                {#if r.description}<span class="small muted">{r.description}</span>{/if}
                {#if have}<span class="small have"><Icon name="check" size={14} /> In your library</span>{/if}
              </span>
            </button>
          </li>
        {/each}
      </ul>
    </section>
  {/if}
</div>

<style>
  .page {
    max-width: 760px;
  }

  .offline {
    display: flex;
    gap: 0.5rem;
    align-items: center;
    margin: 0;
  }

  .note {
    display: flex;
    gap: 0.6rem;
    align-items: flex-start;
    margin: 0;
  }

  .note :global(svg) {
    flex: none;
    margin-top: 0.15em;
  }

  .search {
    display: flex;
    gap: 0.6rem;
    align-items: flex-end;
  }

  .grow {
    flex: 1;
    min-width: 0;
  }

  .hint {
    margin: -0.4rem 0 0;
  }

  .flat {
    margin: 0;
  }

  .results {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .result {
    display: flex;
    gap: 0.8rem;
    width: 100%;
    min-height: 44px;
    text-align: left;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    padding: 0.5rem;
    color: inherit;
  }

  .result:hover {
    border-color: var(--accent);
  }

  .result img,
  .noimg {
    width: 48px;
    aspect-ratio: 2 / 3;
    object-fit: cover;
    border-radius: 3px;
    flex-shrink: 0;
    background: var(--surface-2);
    align-self: flex-start;
  }

  .noimg {
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--text-2);
  }

  .text {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .have {
    display: inline-flex;
    align-items: center;
    gap: 0.3em;
    color: var(--ok);
    font-weight: 600;
  }

  .kind {
    display: inline-flex;
    align-items: center;
    gap: 0.3em;
    color: var(--text-2);
  }

  .preview {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .back {
    align-self: flex-start;
    margin: -0.4rem 0 -0.4rem -0.4rem;
  }

  .top {
    display: flex;
    gap: 1rem;
    align-items: flex-start;
  }

  .info {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .info h2 {
    margin: 0;
    font-family: var(--font-serif);
    font-size: 1.35rem;
  }

  .info h2:focus {
    outline: none;
  }

  .orig {
    color: var(--text-2);
  }

  .overview {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
  }

  .clamp {
    display: -webkit-box;
    -webkit-line-clamp: 6;
    line-clamp: 6;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
</style>
