<script lang="ts">
  import BrowseNav from '../components/BrowseNav.svelte';
  import Icon from '../components/Icon.svelte';
  import Poster from '../components/Poster.svelte';
  import { cleanName } from '../lib/lists';
  import { markdownText } from '../lib/markdown';
  import { router } from '../lib/router.svelte';
  import { library } from '../lib/store.svelte';
  import { toasts } from '../lib/toast.svelte';
  import { normalize, plural } from '../lib/util';

  // Every list, with its first posters and how many movies it has; New list (as in Reading Log).
  let creating = $state(false);
  let name = $state('');
  let description = $state('');
  let ranked = $state(false);
  let saving = $state(false);
  /** A list with the same name, if there is one. */
  const twin = $derived(cleanName(name) ? library.lists.find((l) => normalize(l.name) === normalize(cleanName(name))) : undefined);

  const cards = $derived(
    library.lists.map((l) => {
      const entries = library.listEntries(l);
      return {
        list: l,
        count: entries.length,
        posters: entries.slice(0, 4).map((e) => library.movie(e.movieId)!),
        about: l.description ? markdownText(l.description) : '',
      };
    }),
  );

  function startNew() {
    name = '';
    description = '';
    ranked = false;
    creating = true;
  }

  async function create(e: SubmitEvent) {
    e.preventDefault();
    if (!cleanName(name) || twin || saving) return;
    saving = true;
    try {
      const list = await library.createList(name, { description, ranked });
      creating = false;
      router.go(`/list/${list.id}`);
      toasts.show(`Made the list “${list.name}”. Add movies from a movie’s page, or select several in the Library.`);
    } catch (err) {
      toasts.show(`Couldn’t save: ${err instanceof Error ? err.message : String(err)}`, 'error');
    } finally {
      saving = false;
    }
  }
</script>

<div class="head">
  <h1>Lists</h1>
  <span class="spacer"></span>
  {#if !creating}<button type="button" class="btn small" onclick={startNew}><Icon name="plus" size={16} /> New list</button>{/if}
</div>
<BrowseNav current="lists" />

{#if creating}
  <form class="card stack new" onsubmit={create} aria-labelledby="new-list-h">
    <h2 id="new-list-h">New list</h2>
    <label class="field">
      <span>Name</span>
      <!-- svelte-ignore a11y_autofocus -->
      <input
        bind:value={name}
        maxlength="200"
        autocomplete="off"
        required
        autofocus
        placeholder="Such as Best of 2026"
        aria-invalid={twin ? 'true' : undefined}
        aria-describedby={twin ? 'new-list-twin' : undefined}
      />
    </label>
    {#if twin}
      <p class="small flat" id="new-list-twin" role="status">
        You already have a list called <a href="#/list/{twin.id}">“{twin.name}”</a>. Choose another name, or open that one.
      </p>
    {/if}
    <label class="field">
      <span>Description <span class="muted">(optional)</span></span>
      <textarea bind:value={description} rows="3" placeholder="What it’s for. Markdown works here."></textarea>
    </label>
    <label class="check">
      <input type="checkbox" bind:checked={ranked} />
      <span>Number the movies, as a ranking</span>
    </label>
    <div class="row">
      <button class="btn primary" disabled={!cleanName(name) || !!twin || saving}>{saving ? 'Saving…' : 'Make the list'}</button>
      <button type="button" class="btn ghost" onclick={() => (creating = false)}>Cancel</button>
    </div>
  </form>
{/if}

{#if cards.length}
  <ul class="lists">
    {#each cards as c (c.list.id)}
      <li>
        <a class="card list-card" href="#/list/{c.list.id}">
          <span class="fan" aria-hidden="true">
            {#each [0, 1, 2, 3] as i (i)}
              {@const m = c.posters[i]}
              {#if m}<span class="p"><Poster movie={m} width="56px" /></span>{:else}<span class="p slot"></span>{/if}
            {/each}
          </span>
          <span class="text">
            <strong>{c.list.name}</strong>
            <span class="small muted">{plural(c.count, 'movie')}{c.list.ranked ? ' · ranked' : ''}</span>
            {#if c.about}<span class="small about">{c.about}</span>{/if}
          </span>
        </a>
      </li>
    {/each}
  </ul>
{:else if !creating}
  <div class="card empty">
    <p class="icon"><Icon name="list" size={32} /></p>
    <p>No lists yet. Make one for your favourites, a festival, a marathon or movies to watch with someone.</p>
    <p><button type="button" class="btn primary" onclick={startNew}><Icon name="plus" size={18} /> New list</button></p>
  </div>
{/if}

<style>
  .head {
    display: flex;
    align-items: center;
    gap: 0.6rem;
  }

  .spacer {
    flex: 1;
  }

  .new {
    max-width: 560px;
    margin: 0.5rem 0 1rem;
  }

  .new h2 {
    margin: 0;
  }

  .lists {
    list-style: none;
    margin: 0.5rem 0 0;
    padding: 0;
    display: grid;
    gap: 0.7rem;
  }

  @media (min-width: 700px) {
    .lists {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  .list-card {
    display: flex;
    gap: 0.9rem;
    align-items: center;
    height: 100%;
    color: inherit;
    text-decoration: none;
    -webkit-tap-highlight-color: transparent;
  }

  .list-card:hover {
    background: var(--surface-2);
  }

  /* Up to four posters, overlapping. */
  .fan {
    display: flex;
    flex-shrink: 0;
    width: 146px;
  }

  .p {
    position: relative;
    z-index: 1;
    display: block;
    border-radius: 4px;
    box-shadow: 0 1px 4px rgb(0 0 0 / 0.3);
  }

  .p + .p {
    margin-left: -26px;
  }

  /* An empty place, under the posters: four places on every card, so they line up. */
  .p.slot {
    z-index: 0;
    width: 56px;
    height: 84px;
    background: var(--surface-2);
    box-shadow: none;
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

  .about {
    color: var(--text-2);
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .empty p {
    margin: 0 0 0.6rem;
  }

  .empty .icon {
    color: var(--accent);
  }
</style>
