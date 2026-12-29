<script lang="ts">
  import { onMount } from 'svelte';
  import ComingSoon from './components/ComingSoon.svelte';
  import Icon from './components/Icon.svelte';
  import SyncBadge from './components/SyncBadge.svelte';
  import { checkForUpdate } from './lib/appUpdate';
  import { router } from './lib/router.svelte';
  import { library } from './lib/store.svelte';
  import { prefs } from './lib/prefs.svelte';
  import { sync } from './lib/sync.svelte';
  import { toasts } from './lib/toast.svelte';
  import { BROWSE_KINDS } from './lib/browse';
  import Add from './pages/Add.svelte';
  import BrowseIndex from './pages/BrowseIndex.svelte';
  import Home from './pages/Home.svelte';
  import Library from './pages/Library.svelte';
  import ListPage from './pages/ListPage.svelte';
  import ListsPage from './pages/ListsPage.svelte';
  import MovieForm from './pages/MovieForm.svelte';
  import MoviePage from './pages/MoviePage.svelte';
  import PeoplePage from './pages/PeoplePage.svelte';
  import PersonPage from './pages/PersonPage.svelte';
  import SeriesIndex from './pages/SeriesIndex.svelte';
  import SeriesPage from './pages/SeriesPage.svelte';
  import Settings from './pages/Settings.svelte';

  let loadError = $state('');

  onMount(async () => {
    try {
      await prefs.load();
      await library.load();
      await sync.init();
    } catch (e) {
      loadError = e instanceof Error ? e.message : String(e);
    }
  });

  // Theme: "system" follows the device; otherwise light or dark. A copy in localStorage lets
  // index.html apply it before the first paint.
  $effect(() => {
    const theme = library.settings.theme;
    if (theme === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('movie-app:theme', theme);
    } catch {
      /* private browsing: the theme still applies once the app has loaded */
    }
  });

  // library.json was saved by a newer version of the app: fetch that version.
  $effect(() => {
    if (sync.needsUpdate) void checkForUpdate(true);
  });

  // Reveal inline spoilers in reviews and notes on tap, Enter or Space.
  function revealSpoiler(e: Event) {
    const el = (e.target as HTMLElement).closest?.('.spoiler');
    if (!el) return;
    if (e instanceof KeyboardEvent && e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    // Once shown, screen readers read the words themselves rather than "Spoiler".
    const shown = el.classList.toggle('revealed');
    if (shown) el.removeAttribute('aria-label');
    else el.setAttribute('aria-label', 'Spoiler, activate to reveal');
    el.setAttribute('aria-expanded', String(shown));
  }

  type Nav = { href: string; icon: string; label: string; match: (s: string[]) => boolean };
  const NAV: Nav[] = [
    { href: '#/', icon: 'home', label: 'Home', match: (s) => s.length === 0 },
    {
      href: '#/library',
      icon: 'library',
      label: 'Library',
      match: (s) => ['library', 'movie', 'browse', 'lists', 'list', 'people', 'person', 'series'].includes(s[0]),
    },
    { href: '#/add', icon: 'plus', label: 'Add', match: (s) => s[0] === 'add' || s[0] === 'import' },
    { href: '#/diary', icon: 'diary', label: 'Diary', match: (s) => s[0] === 'diary' },
    { href: '#/stats', icon: 'chart', label: 'Stats', match: (s) => s[0] === 'stats' },
  ];
  // Phones show Search and Settings in the top bar; the side menu lists them.
  const SEARCH: Nav = { href: '#/search', icon: 'search', label: 'Search', match: (s) => s[0] === 'search' };
  const SETTINGS: Nav = { href: '#/settings', icon: 'settings', label: 'Settings', match: (s) => s[0] === 'settings' };
  const SIDE_NAV = [SEARCH, ...NAV, SETTINGS];

  const seg = $derived(router.route.segments);
  const browseKind = $derived(seg[0] === 'browse' ? BROWSE_KINDS.find((k) => k.path === seg[1])?.kind : undefined);
</script>

<svelte:document onclick={revealSpoiler} onkeydown={revealSpoiler} />

<div class="status-strip" aria-hidden="true"></div>

<div class="shell">
  <nav class="side" aria-label="Main">
    <a class="brand" href="#/"><Icon name="film" size={22} /> Movie Log</a>
    {#each SIDE_NAV as n (n.href)}
      <a href={n.href} class:active={n.match(seg)} aria-current={n.match(seg) ? 'page' : undefined}>
        <Icon name={n.icon} />
        {n.label}
      </a>
    {/each}
    <div class="side-sync"><SyncBadge /></div>
  </nav>

  <main>
    <div class="topbar">
      <a class="bar-btn search" href="#/search" class:active={SEARCH.match(seg)} aria-label="Search" aria-current={SEARCH.match(seg) ? 'page' : undefined}>
        <Icon name="search" size={22} />
      </a>
      <SyncBadge />
      <a class="bar-btn" href="#/settings" class:active={SETTINGS.match(seg)} aria-label="Settings" aria-current={SETTINGS.match(seg) ? 'page' : undefined}>
        <Icon name="settings" size={22} />
      </a>
    </div>
    {#if loadError}
      <div class="card">
        <h1>Couldn’t open the library</h1>
        <p>{loadError}</p>
        <p class="muted small">Private browsing sometimes blocks storage. Try a normal window, or reopen the app.</p>
      </div>
    {:else if !library.loaded}
      <p class="muted" role="status">Loading…</p>
    {:else if seg.length === 0}
      <Home />
    {:else if seg[0] === 'settings'}
      <Settings />
    {:else if seg[0] === 'library'}
      <Library />
    {:else if seg[0] === 'add' && seg[1] === 'new'}
      <MovieForm />
    {:else if seg[0] === 'add'}
      <Add />
    {:else if seg[0] === 'movie' && seg[1] && seg[2] === 'edit'}
      {#key seg[1]}<MovieForm movieId={seg[1]} />{/key}
    {:else if seg[0] === 'movie' && seg[1]}
      {#key seg[1]}<MoviePage id={seg[1]} />{/key}
    {:else if seg[0] === 'person' && seg[1]}
      {#key seg[1]}<PersonPage id={seg[1]} />{/key}
    {:else if seg[0] === 'lists'}
      <ListsPage />
    {:else if seg[0] === 'list' && seg[1]}
      {#key seg[1]}<ListPage id={seg[1]} />{/key}
    {:else if seg[0] === 'people' && !seg[1]}
      <PeoplePage />
    {:else if seg[0] === 'series' && seg[1]}
      {#key seg[1]}<SeriesPage id={seg[1]} />{/key}
    {:else if seg[0] === 'series'}
      <SeriesIndex />
    {:else if browseKind}
      {#key browseKind}<BrowseIndex kind={browseKind} />{/key}
    {:else if seg[0] === 'diary'}
      <ComingSoon title="Diary" icon="diary" text="A calendar of what you watched, with a small poster on each day, and a list by month." />
    {:else if seg[0] === 'stats'}
      <ComingSoon title="Stats" icon="chart" text="Movies and hours watched for any period, your ratings, top directors and actors, and your yearly goal." />
    {:else if seg[0] === 'search'}
      <ComingSoon title="Search" icon="search" text="Titles in every script, people, tags, notes and reviews." />
    {:else}
      <h1>Page not found</h1>
      <p><a href="#/">Go to Home</a></p>
    {/if}
  </main>

  <nav class="tabs" aria-label="Main">
    {#each NAV as n (n.href)}
      <a href={n.href} class:active={n.match(seg)} aria-current={n.match(seg) ? 'page' : undefined}>
        <Icon name={n.icon} size={22} />
        <span>{n.label}</span>
      </a>
    {/each}
  </nav>
</div>

<div class="toasts" role="status" aria-live="polite">
  {#each toasts.list as t (t.id)}
    <div class="toast {t.kind}">
      <span>{t.text}</span>
      {#each t.actions as action (action.label)}
        <button type="button" class="toast-action" onclick={() => (toasts.dismiss(t.id), action.run())}>{action.label}</button>
      {/each}
    </div>
  {/each}
</div>

<style>
  .shell {
    min-height: 100dvh;
  }

  main {
    max-width: 1120px;
    margin: 0 auto;
    padding: calc(0.25rem + var(--sat)) 1rem calc(var(--nav-h) + 1.5rem + env(safe-area-inset-bottom));
    padding-left: max(1rem, env(safe-area-inset-left));
    padding-right: max(1rem, env(safe-area-inset-right));
  }

  /* Behind the phone's time and battery (zero height unless the app draws under them). */
  .status-strip {
    position: fixed;
    z-index: 30;
    top: 0;
    left: 0;
    right: 0;
    height: var(--sat);
    background: var(--status-bar);
    pointer-events: none;
  }

  .topbar {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: 0.25rem;
    min-height: 44px;
    margin: 0 -0.5rem 0.25rem;
  }

  .bar-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 44px;
    height: 44px;
    border-radius: var(--radius-sm);
    color: var(--text-2);
  }

  .search {
    margin-right: auto;
  }

  .bar-btn.active {
    color: var(--accent);
  }

  .side {
    display: none;
  }

  .tabs {
    position: fixed;
    z-index: 20;
    left: 0;
    right: 0;
    bottom: 0;
    display: flex;
    background: var(--surface);
    border-top: 1px solid var(--border);
    padding-bottom: env(safe-area-inset-bottom);
    padding-left: env(safe-area-inset-left);
    padding-right: env(safe-area-inset-right);
  }

  .tabs a {
    flex: 1;
    height: var(--nav-h);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    font-size: 0.72rem;
    color: var(--text-2);
    text-decoration: none;
  }

  .tabs a.active {
    color: var(--accent);
    font-weight: 600;
  }

  @media (min-width: 900px) {
    .shell {
      display: grid;
      grid-template-columns: 220px 1fr;
    }

    .tabs,
    .topbar {
      display: none;
    }

    main {
      width: 100%;
      padding: 2rem 2rem 3rem;
    }

    .side {
      display: flex;
      flex-direction: column;
      gap: 0.2rem;
      position: sticky;
      top: 0;
      height: 100dvh;
      padding: calc(1.25rem + var(--sat)) 0.75rem 1.25rem;
      border-right: 1px solid var(--border);
      background: var(--surface);
    }

    .side a {
      display: flex;
      align-items: center;
      gap: 0.7rem;
      min-height: 44px;
      padding: 0 0.8rem;
      border-radius: var(--radius-sm);
      color: var(--text);
      text-decoration: none;
      font-weight: 500;
    }

    .side a:hover {
      background: var(--surface-2);
    }

    .side a.active {
      background: var(--accent-soft);
      color: var(--accent);
    }

    .side .brand {
      font-family: var(--font-serif);
      font-size: 1.2rem;
      font-weight: 700;
      color: var(--accent);
      margin-bottom: 1rem;
    }

    .side .brand:hover {
      background: none;
    }

    .side-sync {
      margin-top: auto;
    }
  }

  .toasts {
    position: fixed;
    z-index: 100;
    left: 50%;
    translate: -50% 0;
    /* --toast-lift: room for a bar a page puts above the tabs (the Library's selection bar). */
    bottom: calc(var(--nav-h) + 1rem + env(safe-area-inset-bottom) + var(--toast-lift, 0px));
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    width: min(440px, calc(100% - 2rem));
    pointer-events: none;
  }

  .toast {
    background: var(--text);
    color: var(--bg);
    padding: 0.7rem 1rem;
    border-radius: var(--radius-sm);
    box-shadow: var(--shadow);
    font-size: 0.9rem;
    display: flex;
    align-items: center;
    gap: 0.75rem;
  }

  .toast span {
    flex: 1;
  }

  .toast-action {
    pointer-events: auto;
    flex: none;
    min-height: 44px;
    background: none;
    border: none;
    padding: 0 0.6rem;
    margin: -0.6rem -0.6rem -0.6rem 0;
    color: inherit;
    font: inherit;
    font-weight: 600;
    text-decoration: underline;
    text-underline-offset: 0.2em;
    cursor: pointer;
  }

  .toast.error {
    background: var(--danger);
    color: #fff;
  }

  :global(:root[data-theme='dark']) .toast.error {
    color: #121114;
  }

  @media (prefers-color-scheme: dark) {
    :global(:root:not([data-theme='light'])) .toast.error {
      color: #121114;
    }
  }

  @media (min-width: 900px) {
    .toasts {
      bottom: calc(1.5rem + var(--toast-lift, 0px));
    }
  }
</style>
