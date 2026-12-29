<script module lang="ts">
  import type { SeriesParts } from '../lib/wikidata';

  // Asked once per series while the app is open, so going back and forth costs nothing.
  const partsCache = new Map<string, Promise<SeriesParts>>();
</script>

<script lang="ts">
  import { untrack } from 'svelte';
  import Icon from '../components/Icon.svelte';
  import Modal from '../components/Modal.svelte';
  import Poster from '../components/Poster.svelte';
  import StarRating from '../components/StarRating.svelte';
  import TextDialog from '../components/TextDialog.svelte';
  import { STATUS_ICON } from '../lib/constants';
  import { renderMarkdown } from '../lib/markdown';
  import { ratingsOf } from '../lib/people';
  import { seriesMovies } from '../lib/series';
  import { isShow, yearsText } from '../lib/shows';
  import { library } from '../lib/store.svelte';
  import { sync } from '../lib/sync.svelte';
  import { toasts } from '../lib/toast.svelte';
  import type { Movie } from '../lib/types';
  import { plural, ratingText } from '../lib/util';
  import { statusLine } from '../lib/viewings';
  import { fetchSeries, LookupError, type Candidate } from '../lib/wikidata';

  // A series' page: its movies in my library in order, watched or not, with my ratings; my notes;
  // and, for a series from Wikidata, the rest of it to add. Nothing fetched is saved.
  let { id }: { id: string } = $props();

  const uid = $props.id();
  const series = $derived(library.collectionsById.get(id));
  const movies = $derived(seriesMovies(library.movies, id));
  const watched = $derived(movies.filter((m) => library.watchedIds.has(m.id)).length);
  const rated = $derived(ratingsOf(movies));
  const total = $derived(series?.totalCount && series.totalCount >= movies.length ? series.totalCount : undefined);

  const summary = $derived.by(() => {
    if (!movies.length) return 'None of its movies are in your library now.';
    const parts = [total ? `${movies.length} of ${total} in your library` : `${plural(movies.length, 'movie')} in your library`, `${watched} watched`];
    // A no-break space keeps the star with its number.
    if (rated.average !== undefined) parts.push(`your average ${rated.average}\u00a0★`);
    return parts.join(' · ');
  });

  const directors = (m: Movie) =>
    (m.directorIds ?? [])
      .map((p) => library.peopleById.get(p)?.name)
      .filter(Boolean)
      .join(', ');
  const meta = (m: Movie) =>
    [m.collectionNumber !== undefined ? `Part ${m.collectionNumber}` : '', isShow(m) ? 'TV show' : '', yearsText(m), directors(m)].filter(Boolean).join(' · ');

  // ---- the rest of the series, from Wikidata ----
  let parts = $state.raw<SeriesParts | null>(null);
  let partsError = $state('');
  let loading = $state(false);

  const qid = $derived(series?.wikidataId && /^Q\d+$/.test(series.wikidataId) ? series.wikidataId : undefined);
  $effect(() => {
    const q = qid;
    untrack(() => void load(q));
  });

  async function load(q: string | undefined) {
    parts = null;
    partsError = '';
    loading = false;
    if (!q) return;
    // Offline, what was already fetched while the app was open still shows.
    if (!navigator.onLine && !partsCache.has(q)) {
      partsError = 'You’re offline. The rest of the series shows when you’re back online.';
      return;
    }
    loading = true;
    let p = partsCache.get(q);
    if (!p) {
      p = fetchSeries(q);
      partsCache.set(q, p);
      p.catch(() => partsCache.delete(q));
    }
    try {
      const found = await p;
      if (q === qid) parts = found;
    } catch (e) {
      if (q === qid) partsError = e instanceof LookupError ? e.message : 'Couldn’t get the series from Wikidata. Try again.';
    } finally {
      if (q === qid) loading = false;
    }
  }

  const here = $derived(new Set(movies.map((m) => m.wikidataId).filter((x): x is string => !!x)));
  const missing = $derived((parts?.parts ?? []).filter((c) => !here.has(c.wikidataId)));
  /** One may be in the library without being in this series (it was changed by hand): it opens. */
  const inLibrary = (c: Candidate) => library.movies.find((m) => m.wikidataId === c.wikidataId);

  function addLink(c: Candidate): string {
    const q = new URLSearchParams({ wd: c.wikidataId, title: c.title });
    if (c.year) q.set('year', String(c.year));
    return `#/add?${q}`;
  }

  // ---- changing it ----
  let editing = $state(false);
  let writing = $state(false);
  let preparing = $state<'edit' | 'notes' | null>(null);
  let name = $state('');
  let count = $state('');

  /** A series is one record: just after opening the app, another device's newer changes to it may be on their way. */
  async function latest(what: 'edit' | 'notes') {
    if (sync.settled) return;
    preparing = what;
    try {
      await sync.fresh();
    } finally {
      preparing = null;
    }
  }

  async function startEdit() {
    await latest('edit');
    if (!series) return;
    name = series.name;
    count = series.totalCount ? String(series.totalCount) : '';
    editing = true;
  }

  async function startNotes() {
    await latest('notes');
    if (series) writing = true;
  }

  const countValue = $derived(count.trim() === '' ? undefined : Number(count));
  const countProblem = $derived(
    countValue === undefined
      ? ''
      : !Number.isInteger(countValue) || countValue < 1 || countValue > 999
        ? 'Type a whole number, or leave it empty.'
        : countValue < movies.length
          ? `You have ${movies.length} of its movies, so it has at least ${movies.length}.`
          : '',
  );

  async function saveEdit(e: Event) {
    e.preventDefault();
    if (!series || !name.trim() || countProblem) return;
    editing = false;
    try {
      const undo = await library.updateSeries(series, { name: name.trim().slice(0, 200), totalCount: countValue });
      toasts.show('Saved the series.', 'info', undefined, { label: 'Undo', run: () => void undo() });
    } catch (err) {
      toasts.show(`Couldn’t save: ${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  }

  async function saveNotes(text: string) {
    if (!series) return;
    const had = series.notes;
    try {
      const undo = await library.updateSeries(series, { notes: text });
      const done = text ? 'Notes saved.' : had ? 'Notes deleted.' : '';
      if (done) toasts.show(done, 'info', undefined, { label: 'Undo', run: () => void undo() });
    } catch (err) {
      toasts.show(`Couldn’t save: ${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  }
</script>

{#if !series}
  <h1>Series not found</h1>
  <p class="muted">It may have been removed, or not have reached this device yet.</p>
  <p><a class="btn" href="#/series"><Icon name="back" size={18} /> All series</a></p>
{:else}
  <article class="stack page">
    <p class="flat back"><a class="btn ghost small" href="#/series"><Icon name="back" size={18} /> Series</a></p>

    <header class="head">
      <div class="title">
        <h1>{series.name}</h1>
        <p class="flat small muted">
          {summary}
          {#if rated.average !== undefined}
            <span class="visually-hidden">(from {plural(rated.rated, 'rated movie')}: {ratingText(rated.average)})</span>
          {/if}
        </p>
      </div>
      <button type="button" class="btn ghost small" onclick={startEdit} disabled={!!preparing} aria-label={preparing === 'edit' ? undefined : 'Edit series'}>
        <Icon name="edit" size={16} />
        {preparing === 'edit' ? 'Getting the latest…' : 'Edit'}
      </button>
    </header>

    {#if movies.length}
      <section class="stack tight" aria-labelledby="{uid}-yours">
        <h2 id="{uid}-yours">Your movies <span class="count">{movies.length}</span></h2>
        <ul class="entries">
          {#each movies as m (m.id)}
            {@const st = library.status(m.id)}
            <li>
              <a href="#/movie/{m.id}" class="row-link">
                <Poster movie={m} width="54px" />
                <span class="text">
                  <strong>{m.title}</strong>
                  {#if meta(m)}<span class="small muted">{meta(m)}</span>{/if}
                  {#if st !== 'none'}<span class="small line"><Icon name={STATUS_ICON[st]} size={13} /> {statusLine(m, library.viewingsOf(m.id), st)}</span>{/if}
                </span>
                {#if m.rating}<span class="stars"><StarRating value={m.rating} size={13} /></span>{/if}
              </a>
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    <section class="stack tight" aria-labelledby="{uid}-notes">
      <div class="section-head">
        <h2 id="{uid}-notes">Notes</h2>
        <button type="button" class="btn ghost small" onclick={startNotes} disabled={!!preparing}>
          <Icon name={series.notes ? 'edit' : 'plus'} size={16} />
          {preparing === 'notes' ? 'Getting the latest…' : series.notes ? 'Edit notes' : 'Add notes'}
        </button>
      </div>
      {#if series.notes}
        <!-- eslint-disable-next-line svelte/no-at-html-tags -- cleaned by DOMPurify -->
        <div class="prose">{@html renderMarkdown(series.notes)}</div>
      {:else}
        <p class="flat small muted">Your notes on the series: the order to watch it in, which ones to skip.</p>
      {/if}
    </section>

    {#if qid}
      <section class="stack tight" aria-labelledby="{uid}-rest" aria-busy={loading}>
        <h2 id="{uid}-rest">The rest of the series</h2>
        {#if loading}
          <p class="flat small muted" role="status">Getting the series from Wikidata…</p>
        {:else if partsError}
          <p class="flat small" role="alert">{partsError}</p>
          {#if navigator.onLine}
            <p class="flat"><button type="button" class="btn" onclick={() => load(qid)}>Try again</button></p>
          {/if}
        {:else if parts}
          {#if !missing.length}
            <p class="flat small muted">
              {parts.parts.length ? 'You have every movie Wikidata lists in this series.' : 'Wikidata doesn’t list the movies in this series.'}
            </p>
          {:else}
            <ul class="entries other">
              {#each missing as c (c.wikidataId)}
                {@const have = inLibrary(c)}
                <li class="row">
                  <Poster movie={{ title: c.title, year: c.year, posterUrl: c.thumbnail, kind: c.kind }} width="54px" />
                  <span class="text">
                    <strong>{c.title}</strong>
                    {#if c.year}<span class="small muted">{c.year}</span>{/if}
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
            From <a href="https://www.wikidata.org/wiki/{qid}" target="_blank" rel="noopener noreferrer">Wikidata</a>{parts.more
              ? '. These are its best-known movies; Wikidata has more.'
              : '.'}
          </p>
        {/if}
      </section>
    {/if}

    <Modal open={editing} title="Edit series" onclose={() => (editing = false)}>
      <form id="{uid}-edit" class="stack" onsubmit={saveEdit}>
        <label class="field">
          <span class="label">Name</span>
          <input bind:value={name} maxlength="200" required autocomplete="off" />
        </label>
        <div class="field">
          <label class="label" for="{uid}-count">Movies in the series <span class="muted">(optional)</span></label>
          <input
            id="{uid}-count"
            bind:value={count}
            inputmode="numeric"
            autocomplete="off"
            aria-invalid={countProblem ? 'true' : undefined}
            aria-describedby="{uid}-count-hint"
          />
          <span class="small {countProblem ? '' : 'muted'}" id="{uid}-count-hint" role={countProblem ? 'alert' : undefined}>
            {countProblem || 'How many there are in all, counting ones you haven’t added. Leave it empty if you don’t know.'}
          </span>
        </div>
      </form>
      {#snippet footer()}
        <button type="button" class="btn ghost" onclick={() => (editing = false)}>Cancel</button>
        <button type="submit" form="{uid}-edit" class="btn primary" disabled={!name.trim() || !!countProblem}>Save</button>
      {/snippet}
    </Modal>

    <TextDialog
      open={writing}
      title="Notes on {series.name}"
      label="Notes"
      value={series.notes ?? ''}
      onclose={() => (writing = false)}
      onsave={(text) => {
        writing = false;
        void saveNotes(text);
      }}
    />
  </article>
{/if}

<style>
  .page {
    max-width: 760px;
  }

  .flat {
    margin: 0;
  }

  .tight {
    gap: 0.5rem;
  }

  h2 {
    margin: 0.5rem 0 0;
  }

  .section-head h2 {
    margin: 0;
  }

  .back {
    margin: -0.4rem 0 0 -0.6rem;
  }

  .head {
    display: flex;
    align-items: flex-start;
    gap: 0.6rem;
  }

  .title {
    flex: 1;
    min-width: 0;
  }

  .title h1 {
    margin: 0 0 0.2rem;
    overflow-wrap: anywhere;
  }

  .head .btn {
    flex-shrink: 0;
  }

  .section-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
  }

  .count {
    font-size: 0.85rem;
    font-weight: 500;
    color: var(--text-2);
  }

  .entries {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .entries li + li {
    border-top: 1px solid var(--border);
  }

  .row-link,
  .row {
    display: flex;
    gap: 0.8rem;
    align-items: center;
    padding: 0.55rem 0;
    color: inherit;
    text-decoration: none;
    -webkit-tap-highlight-color: transparent;
  }

  .row-link:hover strong {
    color: var(--accent);
  }

  .text {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
  }

  .text strong {
    overflow-wrap: anywhere;
  }

  .line {
    display: inline-flex;
    align-items: center;
    gap: 0.3em;
    color: var(--text-2);
  }

  .desc {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .stars {
    flex: none;
    align-self: flex-start;
    margin-top: 0.2rem;
  }

  .row .btn {
    flex-shrink: 0;
  }
</style>
