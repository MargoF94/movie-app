<script lang="ts">
  import BrowseNav from '../components/BrowseNav.svelte';
  import FindBox from '../components/FindBox.svelte';
  import { nameMatches, peopleIndex, ROLE_WORD, type Role } from '../lib/people';
  import { router } from '../lib/router.svelte';
  import { countWords } from '../lib/shows';
  import { library } from '../lib/store.svelte';
  import { collator, plural, ratingText } from '../lib/util';

  // Everyone in my movies: most watched first (then most movies, then name), or A to Z. A box finds
  // a name in any script; Directors, Writers and Actors narrow it to one role. No photos here: they
  // come from Wikipedia on each person's page, and a long list would ask for too many at once.
  // The choices are kept in the address, so Back from a person's page shows the same list.

  const ROLE_TABS: { role: Role | undefined; label: string }[] = [
    { role: undefined, label: 'Everyone' },
    { role: 'director', label: 'Directors' },
    { role: 'creator', label: 'Creators' },
    { role: 'writer', label: 'Writers' },
    { role: 'cast', label: 'Actors' },
  ];
  /** A long list shows this many at first, then this many more at a time. */
  const PAGE = 100;

  const q = $derived(router.route.query);
  const role = $derived(ROLE_TABS.find((t) => t.role && t.role === q.get('role'))?.role);
  const byName = $derived(q.get('sort') === 'name');
  let find = $state(router.route.query.get('find') ?? '');
  let limit = $state(PAGE);

  const everyone = $derived(peopleIndex(library.movies, library.watchedIds, library.peopleById));
  const counts = $derived.by(() => {
    const c: Record<Role, number> = { director: 0, creator: 0, writer: 0, cast: 0 };
    for (const r of everyone) for (const x of r.roles) c[x]++;
    return c;
  });
  const shown = $derived.by(() => {
    const list = everyone.filter((r) => (!role || r.roles.includes(role)) && nameMatches(r.person, find));
    return byName ? [...list].sort((a, b) => collator.compare(a.person.name, b.person.name)) : list;
  });
  // A new search or role starts from the top of the list again.
  $effect(() => {
    void find;
    void role;
    limit = PAGE;
  });

  const roleLabel = $derived(ROLE_TABS.find((t) => t.role === role)?.label ?? '');
  const roleWords = (roles: Role[]) => roles.map((r) => ROLE_WORD[r]).join(', ').replace(/^./, (x) => x.toUpperCase());
  const otherNames = (names: string[] | undefined) => (names ?? []).filter((n) => typeof n === 'string' && n.trim()).join(' · ');
</script>

<h1>People</h1>
<BrowseNav current="people" />

{#if !everyone.length}
  <p class="muted">
    No people yet. Directors, writers and actors come with the movies you add from Wikidata, and with the names you type in Edit details.
  </p>
{:else}
  <div class="roles" role="group" aria-label="Role">
    {#each ROLE_TABS as t (t.label)}
      {@const n = t.role ? counts[t.role] : everyone.length}
      <!-- Creators come with TV shows: no tab for them in a library of movies. -->
      {#if t.role !== 'creator' || n || role === 'creator'}
      <button
        type="button"
        class:on={role === t.role}
        aria-pressed={role === t.role}
        aria-label="{t.label}, {n}"
        onclick={() => router.setQuery({ role: t.role })}
      >
        <span>{t.label}</span>
        <span class="count">{n}</span>
      </button>
      {/if}
    {/each}
  </div>

  <div class="toolbar">
    <FindBox label="Find a name" bind:value={find} />
    <select value={byName ? 'name' : 'watched'} onchange={(e) => router.setQuery({ sort: e.currentTarget.value === 'name' ? 'name' : undefined })} aria-label="Order">
      <option value="watched">Most watched</option>
      <option value="name">A to Z</option>
    </select>
  </div>
  <p class="small muted count-line" role="status">
    {shown.length === everyone.length ? plural(everyone.length, 'person', 'people') : `${shown.length} of ${plural(everyone.length, 'person', 'people')}`}
  </p>

  {#if shown.length}
    <ul class="people" aria-label="People">
      {#each shown.slice(0, limit) as r (r.person.id)}
        {@const other = otherNames(r.person.altNames)}
        <li>
          <a href="#/person/{r.person.id}">
            <span class="who">
              <span class="name">{r.person.name}</span>
              {#if other}<span class="small muted alt">{other}</span>{/if}
              <span class="small muted">{roleWords(r.roles)}</span>
            </span>
            <span class="nums small">
              <span>{countWords(r.movies - r.shows, r.shows)}</span>
              <span class="muted">{r.watched} watched</span>
              {#if r.average !== undefined}
                <span class="muted" aria-hidden="true">{r.average}&nbsp;★</span>
                <span class="visually-hidden">Your average rating: {ratingText(r.average)}</span>
              {/if}
            </span>
          </a>
        </li>
      {/each}
    </ul>
    {#if shown.length > limit}
      <p class="more">
        <button type="button" class="btn" onclick={() => (limit += PAGE)}>Show {Math.min(PAGE, shown.length - limit)} more</button>
      </p>
    {/if}
  {:else if find.trim()}
    <p class="muted">No one matches “{find.trim()}”{role ? ` among the ${roleLabel.toLowerCase()}` : ''}.</p>
  {:else}
    <p class="muted">None of your movies list {roleLabel.toLowerCase()} yet. You can add them in a movie’s Edit details.</p>
  {/if}
{/if}

<style>
  .roles {
    display: flex;
    border-bottom: 1px solid var(--border);
    overflow-x: auto;
    scrollbar-width: none;
  }

  .roles button {
    flex-shrink: 0;
    min-height: 44px;
    min-width: 44px;
    border: none;
    background: none;
    color: var(--text-2);
    font: inherit;
    font-weight: 500;
    padding: 0.6rem 0.8rem;
    border-bottom: 2px solid transparent;
    margin-bottom: -1px;
    white-space: nowrap;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .roles button:hover {
    color: var(--text);
  }

  .roles button.on {
    color: var(--accent);
    border-bottom-color: var(--accent);
    font-weight: 600;
  }

  .count {
    font-size: 0.8rem;
    color: var(--text-2);
    font-weight: 400;
    margin-left: 0.15rem;
  }

  /* Phones: each count under its name, so all four fit across the screen. */
  @media (max-width: 700px) {
    .roles button {
      flex: 1 0 auto;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      line-height: 1.2;
      padding: 0.35rem 0.3rem;
      font-size: 0.9rem;
    }

    .count {
      margin-left: 0;
    }
  }

  .toolbar {
    display: flex;
    gap: 0.5rem;
    margin: 0.75rem 0 0.2rem;
  }

  .toolbar select {
    width: auto;
    flex-shrink: 0;
  }

  .count-line {
    margin: 0.3rem 0 0;
  }

  .people {
    list-style: none;
    margin: 0;
    padding: 0;
    columns: 1;
  }

  @media (min-width: 900px) {
    .people {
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
    align-items: center;
    gap: 1rem;
    min-height: 44px;
    box-sizing: border-box;
    padding: 0.55rem 0.2rem;
    color: inherit;
    text-decoration: none;
    -webkit-tap-highlight-color: transparent;
  }

  li a:hover .name {
    color: var(--accent);
  }

  .who {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 0.05rem;
  }

  .name {
    font-weight: 600;
    overflow-wrap: anywhere;
  }

  .alt {
    overflow-wrap: anywhere;
  }

  .nums {
    flex-shrink: 0;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 0.05rem;
    white-space: nowrap;
  }

  .more {
    margin: 0.8rem 0 0;
  }
</style>
