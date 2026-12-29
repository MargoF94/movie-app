<script lang="ts">
  import { onMount, tick } from 'svelte';
  import AddAs from '../components/AddAs.svelte';
  import Icon from '../components/Icon.svelte';
  import Poster from '../components/Poster.svelte';
  import { addedMessage, findDuplicate, formFor, recordsFromForm, type MovieForm } from '../lib/adding';
  import { allLanguageCodes, COUNTRY_CODES, countryName, languageName } from '../lib/constants';
  import { GENRES } from '../lib/genres';
  import { discardPoster, isRepoPicture, resizeImage, savePoster } from '../lib/posters';
  import { router } from '../lib/router.svelte';
  import { library } from '../lib/store.svelte';
  import { sync } from '../lib/sync.svelte';
  import { toasts } from '../lib/toast.svelte';
  import { isDay } from '../lib/diary';
  import { collator, newId, normalize, nowIso, today } from '../lib/util';
  import type { StatusDetails } from '../lib/viewings';

  // Typing a movie or TV show in (anything Wikidata doesn't have; works offline), or editing its
  // details. Only the fields shown here change; everything else on the movie is kept. A show asks
  // its first and last year, seasons, episodes, episode length and creators.
  let { movieId = undefined }: { movieId?: string } = $props();

  // svelte-ignore state_referenced_locally -- the page is remade for another movie ({#key} in App)
  const editing = !!movieId;
  // Opened from the diary (#/add/new?on=2026-12-20): Watched starts on that day.
  const on = $derived.by(() => {
    const d = router.route.query.get('on');
    return isDay(d) && d <= today() ? d : undefined;
  });
  // Editing: wait for other devices' newer changes first, so they aren't overwritten.
  let ready = $state(!editing);
  let form = $state<MovieForm>(formFor(undefined, new Map()));
  onMount(() => {
    if (!editing) return;
    void sync.fresh().then(() => {
      form = formFor(library.movie(movieId!), library.peopleById);
      ready = true;
    });
  });
  const movie = $derived(movieId ? library.movie(movieId) : undefined);

  let error = $state('');
  let saving = $state(false);
  let titleInput: HTMLInputElement | undefined = $state();

  // ---- poster ----
  let picked = $state.raw<Blob | null>(null);
  let pickedUrl = $state<string | undefined>();
  let fileInput: HTMLInputElement | undefined = $state();

  function pick(e: Event) {
    const file = (e.currentTarget as HTMLInputElement).files?.[0];
    if (!file) return;
    if (pickedUrl) URL.revokeObjectURL(pickedUrl);
    picked = file;
    pickedUrl = URL.createObjectURL(file);
  }

  function removePicture() {
    if (pickedUrl) URL.revokeObjectURL(pickedUrl);
    picked = null;
    pickedUrl = undefined;
    form.posterUrl = undefined;
    if (fileInput) fileInput.value = '';
  }

  // ---- genres: the library's, and the usual ones not used yet ----
  const genreOptions = $derived.by(() => {
    const have = library.named('genres').map((g) => ({ key: g.id, name: g.name, existing: true }));
    const usual = GENRES.filter((g) => !library.genresById.has(g.id) && !library.findNamed('genres', g.name)).map((g) => ({
      key: g.id,
      name: g.name,
      existing: false,
    }));
    return [...have, ...usual].sort((a, b) => collator.compare(a.name, b.name));
  });

  const genreOn = (o: { key: string; name: string; existing: boolean }) =>
    o.existing ? form.genreIds.includes(o.key) : form.newGenres.some((n) => normalize(n) === normalize(o.name));

  function toggleGenre(o: { key: string; name: string; existing: boolean }) {
    if (o.existing) {
      form.genreIds = genreOn(o) ? form.genreIds.filter((id) => id !== o.key) : [...form.genreIds, o.key];
    } else {
      form.newGenres = genreOn(o) ? form.newGenres.filter((n) => normalize(n) !== normalize(o.name)) : [...form.newGenres, o.name];
    }
  }

  let otherGenre = $state('');
  function addOtherGenre() {
    const name = otherGenre.trim();
    if (!name) return;
    const found = library.findNamed('genres', name);
    if (found) {
      if (!form.genreIds.includes(found.id)) form.genreIds = [...form.genreIds, found.id];
    } else if (!form.newGenres.some((n) => normalize(n) === normalize(name))) {
      form.newGenres = [...form.newGenres, name];
    }
    otherGenre = '';
  }
  // Genres typed in that aren't one of the usual ones, shown as chips to remove.
  const typedGenres = $derived(form.newGenres.filter((n) => !GENRES.some((g) => normalize(g.name) === normalize(n))));

  // ---- tags: my own labels ----
  const tagOptions = $derived(library.named('tags'));
  function toggleTag(id: string) {
    form.tagIds = form.tagIds.includes(id) ? form.tagIds.filter((t) => t !== id) : [...form.tagIds, id];
  }
  let otherTag = $state('');
  function addTag() {
    const name = otherTag.trim().replace(/\s+/g, ' ');
    if (!name) return;
    const found = library.findNamed('tags', name);
    if (found) {
      if (!form.tagIds.includes(found.id)) form.tagIds = [...form.tagIds, found.id];
    } else if (!form.newTags.some((n) => normalize(n) === normalize(name))) {
      form.newTags = [...form.newTags, name];
    }
    otherTag = '';
  }

  // ---- countries and languages ----
  const countries = COUNTRY_CODES.map((code) => ({ code, name: countryName(code) })).sort((a, b) => collator.compare(a.name, b.name));
  const languages = allLanguageCodes().map((code) => ({ code, name: languageName(code) }));

  function addCode(list: 'countries' | 'languages', e: Event) {
    const select = e.currentTarget as HTMLSelectElement;
    const code = select.value;
    if (code && !form[list].includes(code)) form[list] = [...form[list], code];
    select.value = '';
  }

  // ---- saving ----

  /** Says what to fix, if anything; true when the form can be saved. */
  function validate(): boolean {
    error = '';
    if (!form.title.trim()) {
      error = 'Give it a title.';
      void tick().then(() => titleInput?.focus());
      return false;
    }
    const yearOk = (text: string) => {
      const y = Number(text);
      return !text.trim() || (Number.isInteger(y) && y >= 1870 && y <= new Date().getFullYear() + 10);
    };
    if (!yearOk(form.year)) {
      error = 'The year should be four digits, such as 1997.';
      return false;
    }
    if (form.runtimeMinutes.trim() && !(Number(form.runtimeMinutes) > 0)) {
      error = show ? 'The episode length should be a number of minutes, such as 45.' : 'The running time should be a number of minutes, such as 95.';
      return false;
    }
    if (show) {
      if (!yearOk(form.endYear)) {
        error = 'The last year should be four digits, such as 2023.';
        return false;
      }
      if (form.endYear.trim() && form.year.trim() && Number(form.endYear) < Number(form.year)) {
        error = 'The last year can’t come before the first.';
        return false;
      }
      for (const [text, what] of [[form.seasonCount, 'seasons'], [form.episodeCount, 'episodes']] as const) {
        const n = Number(text);
        if (text.trim() && !(Number.isInteger(n) && n > 0)) {
          error = `The number of ${what} should be a whole number, such as 3.`;
          return false;
        }
      }
    }
    return true;
  }

  /** Saves the details; a new movie is added with a status. */
  async function save(status?: 'want' | 'watching' | 'watched', when: StatusDetails = {}) {
    if (!validate()) return;
    // A genre or tag typed but not added yet counts.
    addOtherGenre();
    addTag();
    const year = Number(form.year);
    saving = true;
    try {
      await sync.fresh();
      const now = nowIso();
      const base = movieId ? library.movie(movieId) : undefined;
      if (movieId && !base) {
        error = 'This was deleted (maybe on another device), so the changes can’t be saved.';
        return;
      }
      const id = base?.id ?? newId();
      if (!base) {
        const dup = findDuplicate(library.movies, {
          kind: show ? 'show' : undefined,
          title: form.title.trim(),
          originalTitle: form.originalTitle.trim(),
          year: form.year.trim() ? year : undefined,
        });
        if (dup && !confirm(`“${dup.title}”${dup.year ? ` (${dup.year})` : ''} is already in your library. Add it again?`)) return;
      }
      let posterUrl = form.posterUrl;
      if (picked) posterUrl = await savePoster(id, await resizeImage(picked));
      const records = recordsFromForm({ ...form, posterUrl }, library.data, { now, base: base ?? undefined, watchlist: status === 'want', id });
      await library.addRecords(records);
      if (!base && status && status !== 'want') await library.setStatus(records.movie, status, when);
      // A picture of mine that was replaced or removed goes from the data repository too.
      if (base?.posterUrl && base.posterUrl !== posterUrl && isRepoPicture(base.posterUrl)) await discardPoster(base.posterUrl);
      toasts.show(base || !status ? 'Saved.' : addedMessage(records.movie.title, status, when));
      router.go(`/movie/${id}`, !!base);
    } catch (err) {
      error = err instanceof Error ? err.message : 'Couldn’t save. Try again.';
    } finally {
      saving = false;
    }
  }

  function cancel() {
    router.back(movieId ? `/movie/${movieId}` : '/add');
  }

  const show = $derived(form.kind === 'show');
  const previewMovie = $derived({
    title: form.title || 'Untitled',
    year: Number(form.year) || undefined,
    posterUrl: form.posterUrl,
    kind: show ? ('show' as const) : undefined,
  });
</script>

<h1>{editing ? 'Edit details' : 'Type a movie or TV show in'}</h1>

{#if editing && ready && !movie}
  <p>This isn’t in your library any more. <a href="#/library">Go to the library</a></p>
{:else}
  <form
    class="stack page"
    onsubmit={(e) => {
      e.preventDefault();
      // Adding: the status buttons save (Enter in a field does nothing).
      if (editing) void save();
    }}
  >
    {#if !ready}<p class="small muted" role="status">Getting the latest changes…</p>{/if}
    <fieldset class="stack plain" disabled={!ready || saving}>
      <legend class="visually-hidden">Details</legend>
      <div class="card stack">
        <fieldset class="plain">
          <legend class="label">It’s a</legend>
          <div class="kinds">
            <label class="kind"><input type="radio" name="kind" value="movie" bind:group={form.kind} /> <Icon name="film" size={18} /> Movie</label>
            <label class="kind"><input type="radio" name="kind" value="show" bind:group={form.kind} /> <Icon name="tv" size={18} /> TV show</label>
          </div>
        </fieldset>
        <label class="field">
          <span>Title</span>
          <input bind:value={form.title} bind:this={titleInput} required autocomplete="off" />
        </label>
        <div class="grid-2">
          <label class="field">
            <span>Original title</span>
            <input bind:value={form.originalTitle} autocomplete="off" />
          </label>
          <label class="field">
            <span>Original title in Latin letters</span>
            <input bind:value={form.titleReading} autocomplete="off" placeholder="e.g. Sen to Chihiro no Kamikakushi" />
          </label>
        </div>
        {#if show}
          <div class="grid-2">
            <label class="field">
              <span>First year</span>
              <input bind:value={form.year} inputmode="numeric" autocomplete="off" maxlength="4" />
            </label>
            <!-- The hint is outside the label, so it isn't read as part of the field's name. -->
            <div class="field">
              <label class="label" for="add-end-year">Last year</label>
              <input id="add-end-year" bind:value={form.endYear} inputmode="numeric" autocomplete="off" maxlength="4" aria-describedby="end-hint" />
              <span class="small muted" id="end-hint">Leave empty while it’s still running.</span>
            </div>
          </div>
          <div class="grid-2">
            <label class="field">
              <span>Seasons</span>
              <input bind:value={form.seasonCount} inputmode="numeric" autocomplete="off" maxlength="4" />
            </label>
            <label class="field">
              <span>Episodes</span>
              <input bind:value={form.episodeCount} inputmode="numeric" autocomplete="off" maxlength="5" />
            </label>
          </div>
          <label class="field short">
            <span>Episode length (minutes)</span>
            <input bind:value={form.runtimeMinutes} inputmode="numeric" autocomplete="off" maxlength="4" />
          </label>
          <label class="field">
            <span>Created by</span>
            <input bind:value={form.creators} autocomplete="off" placeholder="Names, separated by commas" />
          </label>
        {:else}
          <div class="grid-2">
            <label class="field">
              <span>Year</span>
              <input bind:value={form.year} inputmode="numeric" autocomplete="off" maxlength="4" />
            </label>
            <label class="field">
              <span>Running time (minutes)</span>
              <input bind:value={form.runtimeMinutes} inputmode="numeric" autocomplete="off" maxlength="4" />
            </label>
          </div>
          <label class="field">
            <span>Directed by</span>
            <input bind:value={form.directors} autocomplete="off" placeholder="Names, separated by commas" />
          </label>
        {/if}
      </div>

      <fieldset class="card stack">
        <legend class="label">Genres</legend>
        <div class="chips">
          {#each genreOptions as o (o.key)}
            <button type="button" class="chip toggle" aria-pressed={genreOn(o)} onclick={() => toggleGenre(o)}>
              {#if genreOn(o)}<Icon name="check" size={14} />{/if}{o.name}
            </button>
          {/each}
          {#each typedGenres as name (name)}
            <button type="button" class="chip toggle" aria-pressed="true" aria-label="Remove genre {name}" onclick={() => (form.newGenres = form.newGenres.filter((n) => n !== name))}>
              <Icon name="check" size={14} />{name}
            </button>
          {/each}
        </div>
        <div class="row nowrap">
          <label class="field grow">
            <span>Another genre</span>
            <input
              bind:value={otherGenre}
              autocomplete="off"
              onkeydown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addOtherGenre();
                }
              }}
            />
          </label>
          <button type="button" class="btn" onclick={addOtherGenre} disabled={!otherGenre.trim()}>Add genre</button>
        </div>
      </fieldset>

      <fieldset class="card stack">
        <legend class="label">Tags</legend>
        {#if tagOptions.length || form.newTags.length}
          <div class="chips">
            {#each tagOptions as t (t.id)}
              <button type="button" class="chip toggle" aria-pressed={form.tagIds.includes(t.id)} onclick={() => toggleTag(t.id)}>
                {#if form.tagIds.includes(t.id)}<Icon name="check" size={14} />{/if}{t.name}
              </button>
            {/each}
            {#each form.newTags as name (name)}
              <button type="button" class="chip toggle" aria-pressed="true" aria-label="Remove tag {name}" onclick={() => (form.newTags = form.newTags.filter((n) => n !== name))}>
                <Icon name="check" size={14} />{name}
              </button>
            {/each}
          </div>
        {:else}
          <p class="small muted flat">Your own labels, such as “rainy day” or “with family”. The Library can show just the ones with a tag.</p>
        {/if}
        <div class="row nowrap">
          <label class="field grow">
            <span>New tag</span>
            <input
              bind:value={otherTag}
              autocomplete="off"
              maxlength="80"
              onkeydown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addTag();
                }
              }}
            />
          </label>
          <button type="button" class="btn" onclick={addTag} disabled={!otherTag.trim()}>Add tag</button>
        </div>
      </fieldset>

      <div class="card stack">
        <div class="field">
          <label class="label" for="add-country">Countries</label>
          {#if form.countries.length}
            <div class="chips">
              {#each form.countries as code (code)}
                <button type="button" class="chip toggle" aria-label="Remove {countryName(code)}" onclick={() => (form.countries = form.countries.filter((c) => c !== code))}>
                  {countryName(code)} <Icon name="close" size={14} />
                </button>
              {/each}
            </div>
          {/if}
          <select id="add-country" onchange={(e) => addCode('countries', e)}>
            <option value="">Add a country…</option>
            {#each countries as c (c.code)}<option value={c.code}>{c.name}</option>{/each}
          </select>
        </div>
        <div class="field">
          <label class="label" for="add-language">Languages</label>
          {#if form.languages.length}
            <div class="chips">
              {#each form.languages as code (code)}
                <button type="button" class="chip toggle" aria-label="Remove {languageName(code)}" onclick={() => (form.languages = form.languages.filter((c) => c !== code))}>
                  {languageName(code)} <Icon name="close" size={14} />
                </button>
              {/each}
            </div>
          {/if}
          <select id="add-language" onchange={(e) => addCode('languages', e)}>
            <option value="">Add a language…</option>
            {#each languages as l (l.code)}<option value={l.code}>{l.name}</option>{/each}
          </select>
        </div>
      </div>

      <div class="card stack">
        <label class="field">
          <span>Summary</span>
          <textarea bind:value={form.overview} rows="5"></textarea>
        </label>
        {#if movie?.overviewSource === 'wikipedia' && form.overview.trim() === movie.overview?.trim()}
          <p class="flat small muted">From Wikipedia. Changing it removes the credit.</p>
        {/if}
      </div>

      <div class="card poster-field">
        <Poster movie={previewMovie} preview={pickedUrl} width={96} />
        <div class="stack tight">
          <span class="label">Poster</span>
          <input class="visually-hidden" type="file" accept="image/*" bind:this={fileInput} onchange={pick} id="poster-file" />
          <div class="row">
            <button type="button" class="btn" onclick={() => fileInput?.click()}>
              <Icon name="image" size={18} />
              {pickedUrl || form.posterUrl ? 'Change picture' : 'Choose a picture'}
            </button>
            {#if pickedUrl || form.posterUrl}
              <button type="button" class="btn ghost" onclick={removePicture}>Remove picture</button>
            {/if}
          </div>
          <p class="flat small muted">A photo or a picture; it’s made smaller on this device. Without one, a poster is drawn.</p>
        </div>
      </div>
    </fieldset>

    {#if error}<p class="flat error" role="alert">{error}</p>{/if}

    {#if editing}
      <div class="row">
        <button class="btn primary" disabled={!ready || saving}>{saving ? 'Saving…' : 'Save'}</button>
        <button type="button" class="btn ghost" onclick={cancel}>Cancel</button>
      </div>
    {/if}
  </form>
  {#if !editing}
    <!-- Outside the form: the day it was watched is asked in a form of its own. -->
    <div class="stack page adding">
      <AddAs
        movieTitle={form.title || 'Untitled'}
        runtime={Number(form.runtimeMinutes) || undefined}
        show={show ? { seasonCount: Number(form.seasonCount) || undefined, episodeCount: Number(form.episodeCount) || undefined } : undefined}
        disabled={saving}
        check={validate}
        date={on}
        onadd={(status, when) => void save(status, when)}
      />
      <div class="row"><button type="button" class="btn ghost" onclick={cancel}>Cancel</button></div>
    </div>
  {/if}
{/if}

<style>
  .page {
    max-width: 760px;
  }

  .adding {
    margin-top: 1rem;
  }

  .plain {
    border: 0;
    padding: 0;
    margin: 0;
    min-width: 0;
  }

  /* Movie or TV show. */
  .kinds {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
    margin-top: 0.4rem;
  }

  .kind {
    display: inline-flex;
    align-items: center;
    gap: 0.45em;
    min-height: 44px;
    padding: 0 0.95em 0 0.75em;
    border: 1px solid var(--border);
    border-radius: 999px;
    cursor: pointer;
  }

  .kind:has(input:checked) {
    background: var(--accent-soft);
    border-color: var(--accent);
    font-weight: 600;
  }

  .kind input {
    margin: 0;
    accent-color: var(--accent);
  }

  .short {
    max-width: 16rem;
  }

  fieldset.card {
    margin: 0;
    min-width: 0;
  }

  fieldset.card legend {
    float: left;
    width: 100%;
    padding: 0;
    margin-bottom: 0.2rem;
  }

  fieldset.card legend + * {
    clear: both;
  }

  .toggle {
    border: 1px solid var(--border);
    min-height: 44px;
    padding: 0 0.85em;
    cursor: pointer;
    font: inherit;
    font-size: 0.875rem;
  }

  .toggle[aria-pressed='true'] {
    background: var(--accent-soft);
    border-color: var(--accent);
    color: var(--text);
    font-weight: 600;
  }

  .nowrap {
    flex-wrap: nowrap;
    align-items: flex-end;
  }

  .grow {
    flex: 1;
    min-width: 0;
  }

  .poster-field {
    display: flex;
    gap: 1rem;
    align-items: flex-start;
  }

  .tight {
    gap: 0.5rem;
    min-width: 0;
  }

  .poster-field .btn {
    white-space: normal;
    text-align: left;
  }

  .flat {
    margin: 0;
  }
</style>
