<script lang="ts">
  import Poster from './Poster.svelte';
  import type { Movie } from '../lib/types';

  // Up to four posters, overlapping, for a card standing for several movies (a list, a series).
  // Always four places, so cards line up; it's decoration, the card's text says what it is.
  let { movies }: { movies: Movie[] } = $props();
</script>

<span class="fan" aria-hidden="true">
  {#each [0, 1, 2, 3] as i (i)}
    {@const m = movies[i]}
    {#if m}<span class="p"><Poster movie={m} width="56px" /></span>{:else}<span class="p slot"></span>{/if}
  {/each}
</span>

<style>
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

  /* An empty place, under the posters. */
  .p.slot {
    z-index: 0;
    width: 56px;
    height: 84px;
    background: var(--surface-2);
    box-shadow: none;
  }
</style>
