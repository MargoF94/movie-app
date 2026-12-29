<script lang="ts">
  import BrowseNav from '../components/BrowseNav.svelte';
  import FindBox from '../components/FindBox.svelte';
  import PosterFan from '../components/PosterFan.svelte';
  import { router } from '../lib/router.svelte';
  import { seriesIndex, type SeriesRow } from '../lib/series';
  import { library } from '../lib/store.svelte';
  import { normalize, plural } from '../lib/util';

  // Every series with movies in my library, with how many I have and have watched ("2 of 5" when
  // the total is known). Each opens the series' page. Cards like the Lists page's.

  const q = $derived(router.route.query);
  const byCount = $derived(q.get('sort') === 'count');
  let find = $state(router.route.query.get('find') ?? '');

  const all = $derived(seriesIndex(library.movies, library.collectionsById.values(), library.watchedIds));
  const shown = $derived.by(() => {
    const f = normalize(find);
    const list = f ? all.filter((r) => normalize(r.collection.name).includes(f)) : all;
    return byCount ? [...list].sort((a, b) => b.have - a.have) : list;
  });

  const haveLine = (r: SeriesRow) => (r.total ? `${r.have} of ${r.total} in your library` : plural(r.have, 'movie'));
</script>

<h1>Series</h1>
<BrowseNav current="series" />

{#if !all.length}
  <p class="muted">
    No series yet. Movies found on Wikidata bring theirs. You can also put movies in a series in Edit details, or several at once with
    Select in the Library.
  </p>
{:else}
  <div class="toolbar">
    <FindBox label="Find a series" bind:value={find} />
    <select value={byCount ? 'count' : 'name'} onchange={(e) => router.setQuery({ sort: e.currentTarget.value === 'count' ? 'count' : undefined })} aria-label="Order">
      <option value="name">A to Z</option>
      <option value="count">Most movies</option>
    </select>
  </div>
  <p class="small muted count-line" role="status">
    {shown.length === all.length ? plural(all.length, 'series', 'series') : `${shown.length} of ${plural(all.length, 'series', 'series')}`}
  </p>
  {#if shown.length}
    <ul class="series" aria-label="Series">
      {#each shown as r (r.collection.id)}
        <li>
          <a class="card series-card" href="#/series/{r.collection.id}">
            <PosterFan movies={r.movies} />
            <span class="text">
              <strong>{r.collection.name}</strong>
              <span class="small muted">{haveLine(r)}</span>
              <span class="small muted">{r.watched} watched</span>
            </span>
          </a>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="muted">No series matches “{find}”.</p>
  {/if}
{/if}

<style>
  .toolbar {
    display: flex;
    gap: 0.5rem;
    margin: 0.4rem 0 0.2rem;
  }

  .toolbar select {
    width: auto;
    flex-shrink: 0;
  }

  .count-line {
    margin: 0.3rem 0 0;
  }

  .series {
    list-style: none;
    margin: 0.5rem 0 0;
    padding: 0;
    display: grid;
    gap: 0.7rem;
  }

  @media (min-width: 700px) {
    .series {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  .series-card {
    display: flex;
    gap: 0.9rem;
    align-items: center;
    height: 100%;
    color: inherit;
    text-decoration: none;
    -webkit-tap-highlight-color: transparent;
  }

  .series-card:hover {
    background: var(--surface-2);
  }

  .text {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    min-width: 0;
  }

  .text strong {
    overflow-wrap: anywhere;
  }
</style>
