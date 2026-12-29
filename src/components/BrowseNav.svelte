<script lang="ts">
  // The row of links at the top of the Library and its pages (as in Reading Log's BrowseNav).
  // People, series, genres and the rest join it in the next step. Scrolls sideways when it's wider
  // than the screen.
  let { current }: { current: 'library' | 'lists' } = $props();

  const LINKS = [
    { href: '#/library', label: 'Movies', key: 'library' },
    { href: '#/lists', label: 'Lists', key: 'lists' },
  ] as const;
</script>

<nav class="browse-nav" aria-label="Browse your library">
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
