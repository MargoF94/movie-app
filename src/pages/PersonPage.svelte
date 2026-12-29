<script module lang="ts">
  import type { Filmography, PersonInfo } from '../lib/wikidata';

  // Asked once per person while the app is open, so going back and forth costs nothing.
  const infoCache = new Map<string, Promise<PersonInfo>>();
  const worksCache = new Map<string, Promise<Filmography>>();
</script>

<script lang="ts">
  import { untrack } from 'svelte';
  import Icon from '../components/Icon.svelte';
  import Poster from '../components/Poster.svelte';
  import StarRating, { ratingText } from '../components/StarRating.svelte';
  import { STATUS_LABEL } from '../lib/constants';
  import { creditsByRole, personStats, ROLE_HEADING, ROLE_WORD, ROLES } from '../lib/people';
  import { countText, isShow, yearsText } from '../lib/shows';
  import { library } from '../lib/store.svelte';
  import { plural } from '../lib/util';
  import { fetchFilmography, fetchPersonInfo, LookupError, type PersonCredit } from '../lib/wikidata';

  // A person's page: their movies in my library by role, with counts and my average rating; then,
  // when they're on Wikidata, a short bio and photo from Wikipedia and their other movies to add.
  let { id }: { id: string } = $props();

  const person = $derived(library.peopleById.get(id));
  const credits = $derived(creditsByRole(id, library.movies));
  const stats = $derived(personStats(credits, library.viewings));

  let info = $state.raw<PersonInfo | null>(null);
  let works = $state.raw<Filmography | null>(null);
  let worksError = $state('');
  let loading = $state(false);

  const qid = $derived(person?.wikidataId && /^Q\d+$/.test(person.wikidataId) ? person.wikidataId : undefined);
  $effect(() => {
    const q = qid;
    untrack(() => void load(q));
  });

  function cached<T>(cache: Map<string, Promise<T>>, key: string, get: (k: string) => Promise<T>): Promise<T> {
    let p = cache.get(key);
    if (!p) {
      p = get(key);
      cache.set(key, p);
      p.catch(() => cache.delete(key));
    }
    return p;
  }

  async function load(q: string | undefined) {
    info = null;
    works = null;
    worksError = '';
    loading = false;
    if (!q) return;
    // Offline, what was already fetched while the app was open still shows.
    if (!navigator.onLine && !worksCache.has(q)) {
      worksError = 'You’re offline. Their other movies and shows appear when you’re back online.';
      return;
    }
    loading = true;
    const [i, w] = await Promise.allSettled([
      navigator.onLine || infoCache.has(q) ? cached(infoCache, q, fetchPersonInfo) : Promise.resolve({}),
      cached(worksCache, q, fetchFilmography),
    ]);
    if (q !== qid) return; // another person was opened meanwhile
    loading = false;
    if (i.status === 'fulfilled') info = i.value;
    if (w.status === 'fulfilled') works = w.value;
    else worksError = w.reason instanceof LookupError ? w.reason.message : 'Couldn’t get their movies and shows from Wikidata. Try again.';
  }

  // Their movies from Wikidata that aren't listed above already. One may still be in the library
  // without them on it (only the first ten of a cast are kept): it opens instead of being added.
  const listedWikidata = $derived(
    new Set(ROLES.flatMap((r) => credits[r].map((c) => c.movie.wikidataId)).filter((x): x is string => !!x)),
  );
  const others = $derived((works?.credits ?? []).filter((c) => !listedWikidata.has(c.wikidataId)));
  const inLibrary = (c: PersonCredit) => library.movies.find((m) => m.wikidataId === c.wikidataId);
  const roleWords = (c: PersonCredit) => c.roles.map((r) => ROLE_WORD[r]).join(', ').replace(/^./, (x) => x.toUpperCase());

  function addLink(c: PersonCredit): string {
    const q = new URLSearchParams({ wd: c.wikidataId, title: c.title });
    if (c.year) q.set('year', String(c.year));
    return `#/add?${q}`;
  }

  // Only real Wikipedia addresses become links.
  const wikipedia = $derived(info?.wikipediaUrl && /^https:\/\/en\.wikipedia\.org\/wiki\//.test(info.wikipediaUrl) ? info.wikipediaUrl : undefined);

  /** Their movies and shows in the library, each once. */
  const theirs = $derived([...new Map(ROLES.flatMap((r) => credits[r]).map((c) => [c.movie.id, c.movie])).values()]);
  const summary = $derived.by(() => {
    if (!stats.movies) return 'None of their movies are in your library yet.';
    const parts = [`${countText(theirs)} in your library`, `${stats.watched} watched`];
    // A no-break space keeps the star with its number.
    if (stats.average !== undefined) parts.push(`your average ${stats.average}\u00a0★`);
    return parts.join(' · ');
  });
</script>

{#if !person}
  <h1>Person not found</h1>
  <p>They may have been removed, maybe on another device. <a href="#/library">Go to the library</a></p>
{:else}
  <article class="stack page">
    <header class="top">
      {#if info?.photo}
        <img class="photo" src={info.photo} alt="Photo of {person.name}" crossorigin="anonymous" loading="lazy" />
      {/if}
      <div class="info">
        <h1>{person.name}</h1>
        {#each person.altNames as n (n)}<p class="flat orig">{n}</p>{/each}
        {#if info?.description}<p class="flat small muted">{info.description}</p>{/if}
        <p class="flat small stats">
          {summary}
          {#if stats.average !== undefined}
            <span class="visually-hidden">(from {plural(stats.rated, 'rated movie')}: {ratingText(stats.average)})</span>
          {/if}
        </p>
      </div>
    </header>

    {#if info?.extract}
      <section class="stack tight" aria-label="About {person.name}">
        <p class="flat bio">{info.extract}</p>
        {#if wikipedia}
          <p class="flat small muted">
            From <a href={wikipedia} target="_blank" rel="noopener noreferrer">Wikipedia</a>, under
            <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener noreferrer">CC BY-SA 4.0</a>
          </p>
        {/if}
      </section>
    {/if}

    {#each ROLES as r (r)}
      {#if credits[r].length}
        <section class="stack tight" aria-labelledby="{r}-h">
          <h2 id="{r}-h">{ROLE_HEADING[r]} <span class="count">{credits[r].length}</span></h2>
          <ul class="credits">
            {#each credits[r] as c (c.movie.id)}
              {@const status = library.status(c.movie.id)}
              <li>
                <a class="credit" href="#/movie/{c.movie.id}">
                  <Poster movie={c.movie} width="52px" />
                  <span class="what">
                    <span class="title">{c.movie.title}</span>
                    <span class="small muted">{[isShow(c.movie) ? 'TV show' : '', yearsText(c.movie), c.character ? `as ${c.character}` : ''].filter(Boolean).join(' · ')}</span>
                    {#if status !== 'none'}<span class="small">{STATUS_LABEL[status]}</span>{/if}
                    {#if c.movie.rating}<StarRating value={c.movie.rating} size={14} />{/if}
                  </span>
                </a>
              </li>
            {/each}
          </ul>
        </section>
      {/if}
    {/each}

    {#if qid}
      <section class="stack tight" aria-labelledby="more-h" aria-busy={loading}>
        <h2 id="more-h">Their other movies and shows</h2>
        {#if loading}
          <p class="flat small muted" role="status">Getting their movies and shows from Wikidata…</p>
        {:else if worksError}
          <p class="flat small" role="alert">{worksError}</p>
          {#if navigator.onLine}
            <p class="flat"><button type="button" class="btn" onclick={() => load(qid)}>Try again</button></p>
          {/if}
        {:else if works}
          {#if !others.length}
            <p class="flat small muted">Wikidata doesn’t list other movies or shows for them.</p>
          {:else}
            <ul class="credits">
              {#each others as c (c.wikidataId)}
                {@const have = inLibrary(c)}
                <li class="other">
                  <Poster movie={{ title: c.title, year: c.year, posterUrl: c.thumbnail, kind: c.kind }} width="52px" />
                  <span class="what">
                    <span class="title">{c.title}</span>
                    <span class="small muted">{[c.year, roleWords(c)].filter(Boolean).join(' · ')}</span>
                    {#if c.description}<span class="small muted desc">{c.description}</span>{/if}
                  </span>
                  {#if have}
                    <a class="btn small" href="#/movie/{have.id}" aria-label="Open “{c.title}”, in your library">
                      <Icon name="check" size={16} /> Open
                    </a>
                  {:else}
                    <a class="btn small" href={addLink(c)} aria-label="Add “{c.title}”{c.year ? ` (${c.year})` : ''}">
                      <Icon name="plus" size={16} /> Add
                    </a>
                  {/if}
                </li>
              {/each}
            </ul>
          {/if}
          <p class="flat small muted">
            From <a href="https://www.wikidata.org/wiki/{qid}" target="_blank" rel="noopener noreferrer">Wikidata</a>{works.more
              ? '. These are their best-known movies; Wikidata has more.'
              : '.'}
          </p>
        {/if}
      </section>
    {/if}
  </article>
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

  .photo {
    width: clamp(88px, 26vw, 160px);
    aspect-ratio: 3 / 4;
    object-fit: cover;
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    flex: none;
  }

  .info {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .info h1 {
    margin: 0;
  }

  .orig {
    color: var(--text-2);
  }

  .flat {
    margin: 0;
  }

  .stats {
    margin-top: 0.2rem;
  }

  .bio {
    line-height: 1.55;
  }

  .tight {
    gap: 0.5rem;
  }

  h2 {
    margin: 0.5rem 0 0;
    font-size: 1.15rem;
  }

  .count {
    color: var(--text-2);
    font-weight: 500;
    font-size: 0.95rem;
  }

  .credits {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
  }

  .credits li {
    border-bottom: 1px solid var(--border);
  }

  .credit,
  .other {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.45rem 0;
    min-height: 44px;
  }

  .credit {
    color: inherit;
    text-decoration: none;
  }

  .credit:hover .title {
    text-decoration: underline;
  }

  .what {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.1rem;
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .title {
    font-weight: 600;
  }

  .desc {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .other :global(.btn) {
    flex: none;
  }
</style>
