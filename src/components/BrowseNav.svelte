<script lang="ts">
  import { onMount } from 'svelte';
  import { BROWSE_KINDS } from '../lib/browse';
  import { library } from '../lib/store.svelte';

  // The row of links at the top of the Library and its pages (as in Reading Log's BrowseNav).
  // Scrolls sideways when it's wider than the screen, with the page that's open brought into view.
  let { current }: { current: string } = $props();

  // Once there's a TV show, the first link holds both (not "All": the status tabs under it start with All).
  const LINKS = $derived([
    { href: '#/library', label: library.hasShows ? 'Movies and TV' : 'Movies', key: 'library' },
    { href: '#/lists', label: 'Lists', key: 'lists' },
    { href: '#/people', label: 'People', key: 'people' },
    { href: '#/series', label: 'Series', key: 'series' },
    ...BROWSE_KINDS.map((k) => ({ href: `#/browse/${k.path}`, label: k.label, key: k.path })),
  ]);

  let nav: HTMLElement;

  // On a phone the later links start off-screen: show the open one, without moving the page.
  onMount(() => {
    const on = nav.querySelector<HTMLElement>('a.on');
    if (!on) return;
    const left = on.offsetLeft - nav.offsetLeft;
    if (left + on.offsetWidth > nav.clientWidth) nav.scrollLeft = left - (nav.clientWidth - on.offsetWidth) / 2;
  });
</script>

<nav class="browse-nav" aria-label="Browse your library" bind:this={nav}>
  {#each LINKS as l (l.key)}
    <a href={l.href} class:on={current === l.key} aria-current={current === l.key ? 'page' : undefined}><span>{l.label}</span></a>
  {/each}
</nav>

<style>
  .browse-nav {
    display: flex;
    gap: 0.25rem;
    overflow-x: auto;
    scrollbar-width: none;
    margin: -0.35rem 0 0.15rem;
  }

  /* 44 px to tap; the pill inside is smaller. */
  a {
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    min-width: 44px;
    color: var(--text);
    text-decoration: none;
    -webkit-tap-highlight-color: transparent;
  }

  span {
    padding: 0.3em 0.95em;
    border-radius: 999px;
    background: var(--surface-2);
    font-size: 0.9rem;
    font-weight: 500;
    white-space: nowrap;
  }

  a:hover span {
    background: var(--border);
  }

  a.on span {
    background: var(--accent);
    color: var(--accent-contrast);
    font-weight: 600;
  }

  a:focus-visible {
    outline: none;
  }

  a:focus-visible span {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
</style>
