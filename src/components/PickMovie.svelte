<script lang="ts">
  import { untrack } from 'svelte';
  import { STATUS_LABEL } from '../lib/constants';
  import { pickMovies } from '../lib/diary';
  import { isShow, yearsText } from '../lib/shows';
  import { library } from '../lib/store.svelte';
  import type { Movie } from '../lib/types';
  import Icon from './Icon.svelte';
  import Modal from './Modal.svelte';
  import Poster from './Poster.svelte';

  // Choosing the movie to log a viewing for (the diary's Log a viewing on this day): the watchlist
  // first, then the most recently added; the box finds any title, in any script. A movie that isn't
  // in the library yet is found on Add instead (`onnew`, with what was typed).
  let {
    open,
    day,
    onpick,
    onnew,
    onclose,
  }: {
    open: boolean;
    /** "Saturday, December 20", shown under the title. */
    day: string;
    onpick: (movie: Movie) => void;
    onnew: (typed: string) => void;
    onclose: () => void;
  } = $props();

  const SHOWN = 50;
  const uid = $props.id();
  let query = $state('');
  // A fresh box each time it opens.
  $effect(() => {
    if (open) untrack(() => (query = ''));
  });

  const matches = $derived(open ? pickMovies(library.movies, (id) => library.status(id), query) : []);
  const typed = $derived(query.trim());
</script>

<Modal {open} title="Log a viewing" {onclose}>
  <div class="stack">
    <p class="flat muted">On {day}</p>
    <div class="find">
      <label class="visually-hidden" for="{uid}-find">Find a movie in your library</label>
      <input
        id="{uid}-find"
        type="search"
        bind:value={query}
        placeholder="Find a movie in your library…"
        autocomplete="off"
        enterkeyhint="search"
      />
      <button type="button" class="btn" onclick={() => onnew(typed)}>
        <Icon name="plus" size={18} /> Find a new movie
      </button>
    </div>

    {#if !library.movies.length}
      <p class="flat">Your library is empty. Find the movie with <strong>Find a new movie</strong>.</p>
    {:else if !matches.length}
      <p class="flat" role="status">
        No movie in your library matches “{typed}”. <strong>Find a new movie</strong> looks for it everywhere.
      </p>
    {:else}
      <p class="visually-hidden" role="status">{typed ? `${matches.length} found` : ''}</p>
      <ul class="picks" aria-label="Movies in your library">
        {#each matches.slice(0, SHOWN) as m (m.id)}
          {@const st = library.status(m.id)}
          <li>
            <button type="button" class="pick" onclick={() => onpick(m)}>
              <Poster movie={m} width="40px" />
              <span class="text">
                <strong>{m.title}</strong>
                <span class="small muted">{[isShow(m) ? 'TV show' : '', yearsText(m), st === 'none' ? '' : STATUS_LABEL[st]].filter(Boolean).join(' · ')}</span>
              </span>
            </button>
          </li>
        {/each}
      </ul>
      {#if matches.length > SHOWN}
        <p class="flat small muted">Showing {SHOWN} of {matches.length}. Type a title to find the others.</p>
      {/if}
    {/if}
  </div>
</Modal>

<style>
  .find {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .find input {
    flex: 1 1 14rem;
    min-width: 0;
  }

  .picks {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .picks li + li {
    border-top: 1px solid var(--border);
  }

  .pick {
    display: flex;
    align-items: center;
    gap: 0.8rem;
    width: 100%;
    min-height: 44px;
    padding: 0.45rem 0.25rem;
    border: none;
    background: none;
    color: var(--text);
    font: inherit;
    text-align: left;
    cursor: pointer;
    border-radius: var(--radius-sm);
  }

  .pick:hover {
    background: var(--surface-2);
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
</style>
