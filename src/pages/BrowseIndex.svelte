<script lang="ts">
  import BrowseNav from '../components/BrowseNav.svelte';
  import FindBox from '../components/FindBox.svelte';
  import { BROWSE_KINDS, browseIndex, libraryLink, type BrowseContext, type BrowseKind } from '../lib/browse';
  import { router } from '../lib/router.svelte';
  import { library } from '../lib/store.svelte';
  import { normalize, plural } from '../lib/util';

  // Genres, tags, countries, languages or decades (as in Reading Log's BrowseIndex): each with how
  // many movies have it and how many I watched. Each opens the Library filtered by it, so the
  // Library is their page. The filter box and the order are kept in the address, for Back.
  let { kind }: { kind: BrowseKind } = $props();

  const info = $derived(BROWSE_KINDS.find((k) => k.kind === kind)!);
  const tagsById = $derived(new Map(library.data.tags.filter((t) => !t.deleted).map((t) => [t.id, t])));
  const ctx: BrowseContext = {
    viewingsOf: (id) => library.viewingsOf(id),
    episodesOf: (id) => library.episodesOf(id),
    genreName: (id) => library.genresById.get(id)?.name,
    tagName: (id) => tagsById.get(id)?.name,
  };

  const entries = $derived(browseIndex(library.movies, kind, ctx, library.watchedIds));
  const q = $derived(router.route.query);
  let filter = $state(router.route.query.get('find') ?? '');
  const byCount = $derived(q.get('sort') === 'count');
  // Countries and languages are also found by their codes ("JP", "ru").
  const words = (e: { value: string; label: string }) => normalize(kind === 'country' || kind === 'language' ? `${e.label} ${e.value}` : e.label);
  const shown = $derived.by(() => {
    const f = normalize(filter);
    const list = f ? entries.filter((e) => words(e).includes(f)) : entries;
    return byCount ? [...list].sort((a, b) => b.movies - a.movies) : list;
  });
  const countLine = $derived(
    shown.length === entries.length ? plural(entries.length, info.one, info.many) : `${shown.length} of ${plural(entries.length, info.one, info.many)}`,
  );
</script>

<h1>{info.label}</h1>
<BrowseNav current={info.path} />

{#if !entries.length}
  <p class="muted">{info.empty}</p>
{:else}
  <div class="toolbar">
    <FindBox label="Find a {info.one}" bind:value={filter} />
    <select value={byCount ? 'count' : 'name'} onchange={(e) => router.setQuery({ sort: e.currentTarget.value === 'count' ? 'count' : undefined })} aria-label="Order">
      <option value="name">{kind === 'decade' ? 'Newest first' : 'A to Z'}</option>
      <option value="count">Most movies</option>
    </select>
  </div>
  <p class="small muted count" role="status">{countLine}</p>
  {#if shown.length}
    <ul class="entries" aria-label={info.label}>
      {#each shown as e (e.value)}
        <li>
          <a href={libraryLink(kind, e.value)}>
            <span class="name">{e.label}</span>
            <span class="counts small muted">{plural(e.movies, 'movie')}{e.watched ? ` · ${e.watched} watched` : ''}</span>
          </a>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="muted">Nothing matches “{filter}”.</p>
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

  .count {
    margin: 0.3rem 0 0;
  }

  .entries {
    list-style: none;
    margin: 0;
    padding: 0;
    columns: 1;
  }

  @media (min-width: 800px) {
    .entries {
      columns: 2;
      column-gap: 2rem;
    }
  }

  li {
    break-inside: avoid;
    border-bottom: 1px solid var(--border);
  }

  li a {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 1rem;
    min-height: 44px;
    box-sizing: border-box;
    padding: 0.65rem 0.2rem;
    color: inherit;
    text-decoration: none;
    -webkit-tap-highlight-color: transparent;
  }

  li a:hover .name {
    color: var(--accent);
  }

  .name {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .counts {
    white-space: nowrap;
  }
</style>
