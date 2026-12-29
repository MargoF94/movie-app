<script lang="ts">
  import { onMount } from 'svelte';
  import ManageNames from '../components/ManageNames.svelte';
  import Modal from '../components/Modal.svelte';
  import { APP_VERSION, checkForUpdate } from '../lib/appUpdate';
  import Icon from '../components/Icon.svelte';
  import { backupJson, moviesCsv, previewBackup, viewingsCsv, type BackupPreview } from '../lib/backup';
  import { appAddress, bookmarkletCode } from '../lib/bookmarklet';
  import { COUNTRY_CODES, PLACES, WEEK_STARTS, countryName } from '../lib/constants';
  import { checkRepo } from '../lib/github';
  import { library } from '../lib/store.svelte';
  import { sync } from '../lib/sync.svelte';
  import { toasts } from '../lib/toast.svelte';
  import type { Place, Theme } from '../lib/types';
  import { formatDate, nowIso, plural, today } from '../lib/util';

  // ---- the "Add to Movie Log" bookmark ----
  const bookmarklet = bookmarkletCode(appAddress());
  let showCode = $state(false);

  async function copyBookmarklet() {
    try {
      await navigator.clipboard.writeText(bookmarklet);
      toasts.show('Copied. Now make the bookmark in Safari, as below.');
    } catch {
      showCode = true;
      toasts.show('Couldn’t copy it. Select the code below and copy it instead.', 'error');
    }
  }

  // ---- sync ----
  // Guess the GitHub user from the Pages address (<user>.github.io).
  const guessedOwner = location.hostname.endsWith('.github.io') ? location.hostname.split('.')[0] : '';
  let owner = $state(sync.config?.owner ?? guessedOwner);
  let repo = $state(sync.config?.repo ?? 'movie-data');
  let token = $state('');
  let connecting = $state(false);
  let connectError = $state('');

  async function connect(e: Event) {
    e.preventDefault();
    connectError = '';
    const cfg = {
      owner: (sync.config?.owner ?? owner).trim(),
      repo: (sync.config?.repo ?? repo).trim(),
      token: token.trim(),
    };
    if (!cfg.owner || !cfg.repo || !cfg.token) {
      connectError = 'Fill in all three: your GitHub user name, the data repository and the token.';
      return;
    }
    connecting = true;
    try {
      const info = await checkRepo(cfg);
      if (
        !info.private &&
        !confirm(
          `${info.fullName} is public: anyone could read your movies, ratings and notes. Connect anyway? (Better: make the repository private first, in its Settings on GitHub.)`,
        )
      ) {
        return;
      }
      await sync.configure(cfg);
      token = '';
      if (sync.state === 'error') connectError = sync.error ?? '';
      else toasts.show('Sync is on. This device now shares its library through GitHub.');
    } catch (err) {
      connectError = err instanceof Error ? err.message : String(err);
    } finally {
      connecting = false;
    }
  }

  async function disconnect() {
    if (!confirm('Stop syncing on this device? Your movies stay on this device and in your data repository; the token is forgotten here.')) return;
    await sync.configure(null);
    toasts.show('Sync is off on this device.');
  }

  const lastSynced = $derived(sync.lastSyncedAt ? new Date(sync.lastSyncedAt).toLocaleString() : 'never');

  // ---- waiting for newer settings from other devices before changing them here ----
  let fresh = $state(false);
  onMount(() => {
    void sync.fresh().then(() => {
      fresh = true;
    });
  });

  // ---- preferences ----
  const countries = COUNTRY_CODES.map((code) => ({ code, name: countryName(code) })).sort((a, b) => a.name.localeCompare(b.name));

  // ---- backup ----
  function download(name: string, text: string, type: string) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const exportJson = () => download(`movie-log-${today()}.json`, backupJson(library.data, nowIso()), 'application/json');
  const exportMovies = () => download(`movie-log-movies-${today()}.csv`, moviesCsv(library.data), 'text/csv;charset=utf-8');
  const exportViewings = () => download(`movie-log-viewings-${today()}.csv`, viewingsCsv(library.data), 'text/csv;charset=utf-8');

  let fileInput: HTMLInputElement | undefined = $state();
  // Plain data (not deeply reactive): its records go straight into IndexedDB.
  let preview = $state.raw<BackupPreview | null>(null);
  let previewName = $state('');
  let importing = $state(false);

  async function chooseBackup(e: Event) {
    const file = (e.currentTarget as HTMLInputElement).files?.[0];
    if (fileInput) fileInput.value = '';
    if (!file) return;
    try {
      preview = previewBackup(await file.text(), library.data);
      previewName = file.name;
    } catch (err) {
      toasts.show(err instanceof Error ? err.message : 'Couldn’t read that file.', 'error');
    }
  }

  async function importBackup() {
    if (!preview) return;
    importing = true;
    try {
      const n = await library.applyRemote(preview.collections);
      toasts.show(n ? `Imported ${plural(n, 'change')}.` : 'Nothing new in that file.');
      preview = null;
      if (n) void sync.run();
    } finally {
      importing = false;
    }
  }

  const KINDS: [keyof BackupPreview['counts'], string, string][] = [
    ['movies', 'movie', 'movies'],
    ['viewings', 'viewing', 'viewings'],
    ['people', 'person', 'people'],
    ['collections', 'collection', 'collections'],
    ['lists', 'list', 'lists'],
    ['genres', 'genre', 'genres'],
    ['tags', 'tag', 'tags'],
    ['goals', 'goal', 'goals'],
  ];

  // ---- the app's own version ----
  let updateState = $state<'idle' | 'checking' | 'updating' | 'latest' | 'offline'>('idle');
  async function checkUpdates() {
    if (!navigator.onLine) {
      updateState = 'offline';
      return;
    }
    updateState = 'checking';
    updateState = (await checkForUpdate(true)) ? 'updating' : 'latest';
  }
</script>

<h1>Settings</h1>

<div class="stack page">
  <section class="card stack" aria-labelledby="sync-h">
    <h2 id="sync-h">Sync</h2>
    {#if sync.config}
      <p class="flat">
        Connected to <strong>{sync.config.owner}/{sync.config.repo}</strong>.<br />
        <span class="small muted">Last synced: {lastSynced}</span>
      </p>
      {#if sync.state === 'offline'}
        <p class="flat small muted" role="status">You’re offline. Changes are saved on this device and sync when you’re back online.</p>
      {:else if sync.error}
        <p class="flat error" role="alert">{sync.error}</p>
      {/if}
      <div class="row">
        <button type="button" class="btn primary" disabled={sync.state === 'syncing'} onclick={() => sync.run()}>
          {sync.state === 'syncing' ? 'Syncing…' : 'Sync now'}
        </button>
        <button type="button" class="btn" onclick={disconnect}>Stop syncing</button>
      </div>
      <details>
        <summary class="small">Paste a new token</summary>
        <form class="stack" onsubmit={connect}>
          <label class="field">
            <span>New token</span>
            <input type="password" bind:value={token} autocomplete="off" spellcheck="false" placeholder="github_pat_…" />
          </label>
          {#if connectError}<p class="flat error" role="alert">{connectError}</p>{/if}
          <div><button class="btn" disabled={connecting}>{connecting ? 'Checking…' : 'Save token'}</button></div>
        </form>
      </details>
    {:else}
      <p class="flat small">
        Keeps your library in your private <code>movie-data</code> repository on GitHub, so your phone and computer share
        it. Until then, everything is saved only in this browser.
      </p>
      <form class="stack" onsubmit={connect}>
        <div class="grid-2">
          <label class="field">
            <span>GitHub user name</span>
            <input bind:value={owner} autocapitalize="off" autocomplete="username" spellcheck="false" />
          </label>
          <label class="field">
            <span>Data repository</span>
            <input bind:value={repo} autocapitalize="off" autocomplete="off" spellcheck="false" />
          </label>
        </div>
        <label class="field">
          <span>Access token</span>
          <input type="password" bind:value={token} autocomplete="off" spellcheck="false" placeholder="github_pat_…" />
        </label>
        {#if connectError}<p class="flat error" role="alert">{connectError}</p>{/if}
        <div><button class="btn primary" disabled={connecting}>{connecting ? 'Connecting…' : 'Connect'}</button></div>
      </form>
      <details>
        <summary class="small">How to make the repository and the token</summary>
        <ol class="small help">
          <li>
            On GitHub, make a new repository: <strong>+</strong> (top right) → <strong>New repository</strong>. Name it
            <code>movie-data</code>, choose <strong>Private</strong>, and create it.
          </li>
          <li>
            Profile picture → <strong>Settings</strong> → <strong>Developer settings</strong> →
            <strong>Personal access tokens</strong> → <strong>Fine-grained tokens</strong> →
            <strong>Generate new token</strong>.
          </li>
          <li>Name it “Movie Log”. Repository access: <strong>Only select repositories</strong> → <code>movie-data</code>.</li>
          <li>Permissions → <strong>Contents</strong>: <strong>Read and write</strong>. Nothing else is needed.</li>
          <li>Generate it, copy it, and paste it above. It stays on this device only; do the same on each device.</li>
        </ol>
      </details>
    {/if}
  </section>

  <section class="card stack" aria-labelledby="details-h">
    <h2 id="details-h">Movie and TV show details</h2>
    <p class="flat small">
      Searching, links and posters use <a href="https://www.wikidata.org/" target="_blank" rel="noopener noreferrer">Wikidata</a>
      (Wikipedia’s free database of facts) and <a href="https://en.wikipedia.org/" target="_blank" rel="noopener noreferrer">Wikipedia</a>.
      No key or account is needed.
    </p>
    <p class="flat small muted">
      Facts come from Wikidata, free for anyone to use (CC0). Movie summaries are the first paragraph of their Wikipedia
      article (CC BY-SA 4.0), credited on each movie. Posters belong to their studios and are shown from Wikipedia.
      If a movie is missing or wrong there, you can type it in or edit its details here.
    </p>
    <p class="flat small muted">
      TV shows’ seasons and episodes come from <a href="https://www.tvmaze.com/" target="_blank" rel="noopener noreferrer">TVmaze</a>
      (CC BY-SA 4.0), credited on each show. It’s sent only a show’s TVmaze or IMDb number, or its title.
    </p>
  </section>

  <section class="card stack" aria-labelledby="clip-h">
    <h2 id="clip-h">Add from TMDB</h2>
    <p class="flat small">
      A bookmark that adds the movie or TV show you’re looking at on TMDB (it works on IMDb, Letterboxd and Wikipedia
      too). It opens Movie Log’s Add page with it, and you choose how to add it.
    </p>

    <h3 class="small">On a computer</h3>
    <p class="flat small">
      Drag this button to your bookmarks bar (if the bar is hidden, show it with Ctrl+Shift+B, or ⌘+Shift+B on a Mac).
      Then, on a movie’s or TV show’s page, click the bookmark.
    </p>
    <p class="flat">
      <a
        class="btn bookmarklet"
        href={bookmarklet}
        onclick={(e) => {
          e.preventDefault();
          toasts.show('Drag this button to your bookmarks bar. Clicking it here does nothing.');
        }}
      >
        <Icon name="bookmark" size={18} /> Add to Movie Log
      </a>
    </p>

    <h3 class="small">On iPhone</h3>
    <ol class="small help">
      <li><button type="button" class="btn small" onclick={copyBookmarklet}>Copy the bookmark</button></li>
      <li>
        In Safari, save any page as a bookmark: <strong>•••</strong> (bottom right) → <strong>Share</strong> →
        <strong>Add Bookmark</strong> → <strong>Save</strong>.
      </li>
      <li>
        Open your bookmarks (<strong>•••</strong> → <strong>Bookmarks</strong>), tap <strong>Edit</strong>, then the new
        bookmark. Name it “Add to Movie Log”, replace its address with what you copied, and tap <strong>Done</strong>.
      </li>
      <li>
        To use it, on a movie’s or show’s page on TMDB tap the address bar, type “Add to Movie Log”, and tap the bookmark when
        Safari suggests it.
      </li>
    </ol>
    <p class="flat small muted">
      On iPhone the bookmark opens Movie Log in Safari, which keeps its own copy, apart from the app on your Home Screen.
      Connect sync in Safari too (with a token of its own), and what you add there reaches the app.
    </p>
    <details bind:open={showCode}>
      <summary class="small">Show the code</summary>
      <textarea class="code" readonly rows="4" aria-label="The bookmark’s code">{bookmarklet}</textarea>
    </details>
  </section>

  <section class="card stack" aria-labelledby="prefs-h">
    <h2 id="prefs-h">Preferences</h2>
    {#if !fresh}<p class="flat small muted" role="status">Getting your latest settings from your other devices…</p>{/if}
    <fieldset class="grid-2" disabled={!fresh}>
      <legend class="visually-hidden">Preferences</legend>
      <label class="field">
        <span>Theme</span>
        <select value={library.settings.theme} onchange={(e) => library.saveSettings({ theme: e.currentTarget.value as Theme })}>
          <option value="system">Match the device</option>
          <option value="dark">Dark</option>
          <option value="light">Light</option>
        </select>
      </label>
      <label class="field">
        <span>Where you usually watch</span>
        <select
          value={library.settings.place ?? 'streaming'}
          onchange={(e) => library.saveSettings({ place: e.currentTarget.value as Place })}
        >
          {#each PLACES as p (p.value)}<option value={p.value}>{p.label}</option>{/each}
        </select>
        <span class="small muted">Used when you log a viewing in one tap.</span>
      </label>
      <label class="field">
        <span>First day of the week</span>
        <select
          value={String(library.settings.weekStart ?? 1)}
          onchange={(e) => library.saveSettings({ weekStart: Number(e.currentTarget.value) as 0 | 1 | 6 })}
        >
          {#each WEEK_STARTS as w (w.value)}<option value={String(w.value)}>{w.label}</option>{/each}
        </select>
      </label>
      <label class="field">
        <span>Country for release dates</span>
        <select
          value={library.settings.region ?? ''}
          onchange={(e) => library.saveSettings({ region: e.currentTarget.value || undefined })}
        >
          <option value="">Not set</option>
          {#each countries as c (c.code)}<option value={c.code}>{c.name}</option>{/each}
        </select>
      </label>
    </fieldset>
  </section>

  <section class="card stack" aria-labelledby="names-h">
    <h2 id="names-h">Genres and tags</h2>
    <div>
      <ManageNames collection="genres" noun="genre" />
      <ManageNames collection="tags" noun="tag" />
    </div>
  </section>

  <section class="card stack" aria-labelledby="backup-h">
    <h2 id="backup-h">Backup and export</h2>
    <p class="flat small muted">
      {plural(library.movies.length, 'movie')} and {plural(library.viewings.length, 'viewing')} on this device. A backup is
      the whole library in one file; importing one merges it with what’s here (newer changes win).
    </p>
    <div class="row">
      <button type="button" class="btn" onclick={exportJson}>Download backup</button>
      <button type="button" class="btn" onclick={() => fileInput?.click()}>Import backup…</button>
      <input bind:this={fileInput} type="file" accept="application/json,.json" hidden onchange={chooseBackup} />
    </div>
    <div class="row">
      <button type="button" class="btn" onclick={exportMovies}>Movies as CSV</button>
      <button type="button" class="btn" onclick={exportViewings}>Viewings as CSV</button>
    </div>
    <p class="flat small muted">
      CSV files open in Numbers, Excel or Google Sheets. Pictures you add are kept in your data repository, not in the
      backup file. Imports from Letterboxd and IMDb come in a later update.
    </p>
  </section>

  <section class="card stack" aria-labelledby="version-h">
    <h2 id="version-h">App version</h2>
    <p class="flat small muted">
      This device has the version from {APP_VERSION}. New versions download by themselves, and the app reloads into them
      when you’re not typing.
    </p>
    <div class="row">
      <button type="button" class="btn" disabled={updateState === 'checking' || updateState === 'updating'} onclick={checkUpdates}>
        {updateState === 'checking' ? 'Checking…' : 'Check for updates'}
      </button>
      {#if updateState === 'updating'}
        <span class="small" role="status">Downloading the new version. The app reloads in a moment.</span>
      {:else if updateState === 'latest'}
        <span class="small muted" role="status">You have the latest version.</span>
      {:else if updateState === 'offline'}
        <span class="small muted" role="status">You’re offline. Try again when connected.</span>
      {/if}
    </div>
  </section>
</div>

<Modal open={!!preview} title="Import this backup?" onclose={() => (preview = null)}>
  {#if preview}
    <div class="stack">
      <p class="flat">
        <strong>{previewName}</strong>{#if preview.info.savedAt}, saved {formatDate(preview.info.savedAt.slice(0, 10))}{/if}, has:
      </p>
      <ul class="kinds">
        {#each KINDS as [kind, one, many] (kind)}
          {#if preview.counts[kind]}
            <li>
              {plural(preview.counts[kind], one, many)}
              {#if preview.changes[kind]}<span class="muted small">· {preview.changes[kind]} new or newer than here</span>{/if}
            </li>
          {/if}
        {/each}
      </ul>
      {#if preview.totalChanges === 0}
        <p class="flat">Everything in it is already on this device. Nothing would change.</p>
      {:else}
        <p class="flat">
          Importing merges it with your library: anything newer in the file replaces what’s here; nothing newer here is
          replaced.
        </p>
        {#if preview.deletes.movies || preview.deletes.viewings}
          <p class="flat warn" role="alert">
            The file deletes {[
              preview.deletes.movies ? plural(preview.deletes.movies, 'movie') : '',
              preview.deletes.viewings ? plural(preview.deletes.viewings, 'viewing') : '',
            ]
              .filter(Boolean)
              .join(' and ')} that are on this device (they were deleted later on another device).
          </p>
        {/if}
      {/if}
    </div>
  {/if}
  {#snippet footer()}
    <button type="button" class="btn ghost" onclick={() => (preview = null)}>Cancel</button>
    <button type="button" class="btn primary" disabled={importing || !preview?.totalChanges} onclick={importBackup}>
      {importing ? 'Importing…' : 'Import'}
    </button>
  {/snippet}
</Modal>

<style>
  .page {
    max-width: 760px;
  }

  h2 {
    margin: 0;
  }

  .flat {
    margin: 0;
  }


  .warn {
    color: var(--warn);
  }

  fieldset {
    border: none;
    margin: 0;
    padding: 0;
    min-width: 0;
  }

  details form {
    margin-top: 0.5rem;
  }

  .bookmarklet {
    cursor: grab;
  }

  h3 {
    margin: 0.4rem 0 0;
  }

  .code {
    margin-top: 0.4rem;
    font-family: ui-monospace, monospace;
    font-size: 0.8rem;
    word-break: break-all;
  }

  .help {
    padding-left: 1.2rem;
    margin: 0.25rem 0 0;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }

  .kinds {
    margin: 0;
    padding-left: 1.2rem;
  }
</style>
