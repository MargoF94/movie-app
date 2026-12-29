<script lang="ts">
  import { untrack } from 'svelte';
  import { PLACES } from '../lib/constants';
  import { library } from '../lib/store.svelte';
  import type { Place, Viewing, ViewingOutcome } from '../lib/types';
  import { formatDate, today, toDateString } from '../lib/util';
  import {
    companions,
    detailsOf,
    FORMATS,
    joinFormat,
    splitFormat,
    STREAMING_SERVICES,
    suggestions,
    type ViewingDetails,
    type ViewingEdit,
  } from '../lib/viewings';
  import ChoiceField from './ChoiceField.svelte';
  import Modal from './Modal.svelte';
  import PeopleField from './PeopleField.svelte';
  import StarRating from './StarRating.svelte';

  // The viewing sheet: when a movie was watched (or stopped), and optionally where, who with,
  // the format, the rating that day and a note. Also edits one viewing, how it went included.
  // For a TV show (`show`), how far is a season and episode, and Watched is the day I finished it.
  let {
    open,
    mode,
    finishing = false,
    viewing = undefined,
    date: startDate = undefined,
    runtime = undefined,
    show = undefined,
    movieTitle,
    onsave,
    onclose,
  }: {
    open: boolean;
    /** watched / stopped: changing the status; edit: one viewing, how it went too. */
    mode: 'watched' | 'stopped' | 'edit';
    /** Finishing or stopping the viewing in progress. */
    finishing?: boolean;
    /** The viewing edited, or the one in progress being finished (its details are filled in). */
    viewing?: Viewing;
    /** The day it starts on when logging (a day chosen in the diary); today otherwise. */
    date?: string;
    runtime?: number;
    /** Set for a TV show: its size, as far as known. */
    show?: { seasonCount?: number; episodeCount?: number };
    movieTitle: string;
    onsave: (fields: ViewingEdit) => void;
    onclose: () => void;
  } = $props();

  const uid = $props.id();
  const formId = `${uid}-form`;

  type Day = 'today' | 'yesterday' | 'other' | 'unknown';
  const yesterday = () => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return toDateString(d);
  };

  let outcome = $state<'finished' | ViewingOutcome>('finished');
  let day = $state<Day>('today');
  let otherDate = $state('');
  let minutes = $state('');
  let season = $state('');
  let episode = $state('');
  let rating = $state<number | undefined>(undefined);
  let place = $state<Place | undefined>(undefined);
  let service = $state('');
  let venue = $state('');
  let withWhom = $state('');
  let formats = $state<string[]>([]);
  let otherFormat = $state('');
  let note = $state('');
  let error = $state('');

  // Start from the viewing (or today, at the usual place) each time it opens, and only then:
  // a sync arriving meanwhile mustn't wipe what's being typed.
  $effect(() => {
    if (open) untrack(fill);
  });

  function fill() {
    const v = viewing;
    outcome = mode === 'stopped' ? 'stopped' : mode === 'watched' ? 'finished' : (v?.outcome ?? 'finished');
    const date = mode === 'edit' ? v?.date : (startDate ?? today());
    // A local first: reading `day` here would start this again at every choice.
    const start: Day = !date ? 'unknown' : date === today() ? 'today' : date === yesterday() ? 'yesterday' : 'other';
    day = start;
    otherDate = start === 'other' ? date! : '';
    const far = mode !== 'watched';
    minutes = v?.stoppedAtMinutes !== undefined && far ? String(v.stoppedAtMinutes) : '';
    season = v?.stoppedAtSeason !== undefined && far ? String(v.stoppedAtSeason) : '';
    episode = v?.stoppedAtEpisode !== undefined && far ? String(v.stoppedAtEpisode) : '';
    const d: ViewingDetails = v ? detailsOf(v) : { place: library.settings.place };
    rating = d.rating;
    place = d.place;
    service = d.service ?? '';
    venue = d.venue ?? '';
    withWhom = d.with ?? '';
    const f = splitFormat(d.format);
    formats = f.chosen;
    otherFormat = f.other;
    note = d.note ?? '';
    error = '';
  }

  // A show is watched over many days: Watched asks when I finished it.
  const finishWord = $derived(finishing || show ? 'When did you finish it?' : 'When did you watch it?');
  const title = $derived(mode === 'edit' ? 'Edit viewing' : mode === 'stopped' ? 'Didn’t finish' : finishWord);
  const dayQuestion = $derived(
    outcome === 'watching' ? 'When did you start?' : outcome === 'stopped' ? 'When did you stop?' : show ? 'When did you finish it?' : 'When did you watch it?',
  );
  const showSize = $derived(
    show ? [show.seasonCount ? `${show.seasonCount} season${show.seasonCount === 1 ? '' : 's'}` : '', show.episodeCount ? `${show.episodeCount} episode${show.episodeCount === 1 ? '' : 's'}` : ''].filter(Boolean).join(', ') : '',
  );
  const showMinutes = $derived(outcome !== 'finished');
  const DAYS: { value: Day; label: string }[] = [
    { value: 'today', label: 'Today' },
    { value: 'yesterday', label: 'Yesterday' },
    { value: 'other', label: 'Another day' },
    { value: 'unknown', label: 'I don’t remember' },
  ];
  const OUTCOMES: { value: 'finished' | ViewingOutcome; label: string }[] = [
    { value: 'finished', label: 'Watched all of it' },
    { value: 'watching', label: 'Still watching' },
    { value: 'stopped', label: 'Didn’t finish' },
  ];

  // Earlier answers, offered in the dropdowns: services and channels apart, people one by one.
  const services = $derived(open ? suggestions(library.viewings, 'service', 'streaming') : []);
  const channels = $derived(open ? suggestions(library.viewings, 'service', 'tv') : []);
  const venues = $derived(open ? suggestions(library.viewings, 'venue', 'cinema') : []);
  const people = $derived(open ? companions(library.viewings) : []);

  function choosePlace(p: Place) {
    const next = place === p ? undefined : p;
    // A streaming service isn't a TV channel: changing between them starts that field afresh.
    if ((place === 'streaming' && next === 'tv') || (place === 'tv' && next === 'streaming')) service = '';
    place = next;
  }

  function toggleFormat(f: string) {
    formats = formats.includes(f) ? formats.filter((x) => x !== f) : [...formats, f];
  }

  function save(e: Event) {
    e.preventDefault();
    error = '';
    let date: string | undefined;
    if (day === 'today') date = today();
    else if (day === 'yesterday') date = yesterday();
    else if (day === 'other') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(otherDate)) {
        error = 'Choose the day, or “I don’t remember”.';
        return;
      }
      if (otherDate > today()) {
        error = 'That day hasn’t come yet. Choose a day up to today.';
        return;
      }
      date = otherDate;
    }
    let got: number | undefined;
    let atSeason: number | undefined;
    let atEpisode: number | undefined;
    if (showMinutes && show) {
      // A season or episode number: a whole number from 1.
      const whole = (text: string, what: string): number | undefined | null => {
        if (!text.trim()) return undefined;
        const n = Number(text.trim());
        if (Number.isInteger(n) && n >= 1 && n < 10000) return n;
        error = `The ${what} should be a whole number, such as 2.`;
        return null;
      };
      const s = whole(season, 'season');
      if (s === null) return;
      const ep = whole(episode, 'episode');
      if (ep === null) return;
      atSeason = s;
      atEpisode = ep;
    } else if (showMinutes && minutes.trim()) {
      got = Number(minutes);
      if (!Number.isInteger(got) || got < 0) {
        error = 'Minutes should be a whole number, such as 45.';
        return;
      }
    }
    const details: ViewingDetails = {
      place,
      service: place === 'streaming' || place === 'tv' ? service.trim() || undefined : undefined,
      venue: place === 'cinema' ? venue.trim() || undefined : undefined,
      with: withWhom.trim() || undefined,
      format: joinFormat(formats, otherFormat),
      rating: outcome === 'watching' ? undefined : rating,
      note: note.trim() || undefined,
    };
    for (const k of Object.keys(details) as (keyof ViewingDetails)[]) if (details[k] === undefined) delete details[k];
    onsave({ outcome: outcome === 'finished' ? undefined : outcome, date, minutes: got, season: atSeason, episode: atEpisode, details });
  }
</script>

<Modal {open} {title} {onclose}>
  <!-- novalidate: it says what to fix in its own words. -->
  <form id={formId} class="stack" novalidate onsubmit={save}>
    <p class="flat muted movie">{movieTitle}{viewing?.date && mode === 'edit' ? `, ${formatDate(viewing.date)}` : ''}</p>

    {#if mode === 'edit'}
      <fieldset>
        <legend class="label">How it went</legend>
        <div class="choices">
          {#each OUTCOMES as o (o.value)}
            <label class="choice"><input type="radio" name="outcome" value={o.value} bind:group={outcome} /> {o.label}</label>
          {/each}
        </div>
      </fieldset>
    {/if}

    <fieldset>
      <legend class:label={mode !== 'watched'} class:visually-hidden={mode === 'watched'}>{dayQuestion}</legend>
      <div class="choices">
        {#each DAYS as d (d.value)}
          <label class="choice"><input type="radio" name="day" value={d.value} bind:group={day} /> {d.label}</label>
        {/each}
      </div>
      {#if day === 'other'}
        <label class="field date">
          <span>Day</span>
          <input type="date" bind:value={otherDate} max={today()} />
        </label>
      {/if}
    </fieldset>

    {#if showMinutes && show}
      <fieldset aria-describedby={showSize ? `${uid}-size` : undefined}>
        <legend class="label">{outcome === 'watching' ? 'How far are you? (optional)' : 'How far did you get? (optional)'}</legend>
        <div class="row far">
          <label class="field">
            <span>Season</span>
            <input id="{uid}-season" bind:value={season} inputmode="numeric" autocomplete="off" maxlength="4" />
          </label>
          <label class="field">
            <span>Episode</span>
            <input id="{uid}-episode" bind:value={episode} inputmode="numeric" autocomplete="off" maxlength="4" />
          </label>
        </div>
        {#if showSize}<span class="small muted" id="{uid}-size">It has {showSize}.</span>{/if}
      </fieldset>
    {:else if showMinutes}
      <div class="field">
        <label class="label" for="{uid}-minutes">
          {outcome === 'watching' ? 'How far are you? (minutes, optional)' : 'How far did you get? (minutes, optional)'}
        </label>
        <input
          id="{uid}-minutes"
          bind:value={minutes}
          inputmode="numeric"
          autocomplete="off"
          maxlength="4"
          aria-describedby={runtime ? `${uid}-runtime` : undefined}
        />
        {#if runtime}<span class="small muted" id="{uid}-runtime">It runs {runtime} min.</span>{/if}
      </div>
    {/if}

    {#if outcome !== 'watching'}
      <div class="field">
        <span class="label" id="{uid}-rating">Your rating that day</span>
        <div class="row rating-row">
          <StarRating value={rating} size={30} label="Your rating that day" onchange={(v) => (rating = v)} />
          {#if rating}<button type="button" class="btn ghost small" onclick={() => (rating = undefined)}>Clear</button>{/if}
        </div>
      </div>
    {/if}

    <h3 class="details-h">Details <span class="small muted">(all optional)</span></h3>

    <div class="field">
      <span class="label" id="{uid}-where">Where</span>
      <div class="choices" role="group" aria-labelledby="{uid}-where">
        {#each PLACES as p (p.value)}
          <button type="button" class="choice" aria-pressed={place === p.value} onclick={() => choosePlace(p.value)}>
            {p.label}
          </button>
        {/each}
      </div>
    </div>

    {#if place === 'cinema'}
      <ChoiceField label="Cinema" bind:value={venue} used={venues} otherLabel="Another cinema…" />
    {:else if place === 'streaming'}
      <ChoiceField
        label="Service"
        bind:value={service}
        used={services}
        common={STREAMING_SERVICES}
        commonLabel="Streaming services"
        otherLabel="Another service…"
        maxlength={80}
      />
    {:else if place === 'tv'}
      <ChoiceField label="Channel" bind:value={service} used={channels} otherLabel="Another channel…" maxlength={80} />
    {/if}

    <PeopleField label="Who with" bind:value={withWhom} known={people} />

    <div class="field">
      <span class="label" id="{uid}-format">Format</span>
      <div class="choices" role="group" aria-labelledby="{uid}-format">
        {#each FORMATS as f (f)}
          <button type="button" class="choice" aria-pressed={formats.includes(f)} onclick={() => toggleFormat(f)}>{f}</button>
        {/each}
      </div>
      <label class="field other">
        <span class="small">Other format</span>
        <input bind:value={otherFormat} autocomplete="off" maxlength="80" placeholder="Such as 70 mm" />
      </label>
    </div>

    <div class="field">
      <label class="label" for="{uid}-note">Note</label>
      <textarea id="{uid}-note" bind:value={note} rows="4" maxlength="20000" aria-describedby="{uid}-note-hint"></textarea>
      <span class="small muted" id="{uid}-note-hint">Put a spoiler between two bars on each side, ||like this||, to hide it until tapped.</span>
    </div>

    {#if error}<p class="flat error" role="alert">{error}</p>{/if}
  </form>
  {#snippet footer()}
    <button type="button" class="btn ghost" onclick={onclose}>Cancel</button>
    <button type="submit" form={formId} class="btn primary">Save</button>
  {/snippet}
</Modal>

<style>
  .flat {
    margin: 0;
  }

  .movie {
    font-weight: 600;
    overflow-wrap: anywhere;
  }

  fieldset {
    border: 0;
    margin: 0;
    padding: 0;
    min-width: 0;
  }

  legend.label {
    padding: 0;
    margin-bottom: 0.4rem;
  }

  .choices {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }

  .choice {
    display: inline-flex;
    align-items: center;
    gap: 0.45em;
    min-height: 44px;
    padding: 0 0.9em 0 0.7em;
    border: 1px solid var(--border);
    border-radius: 999px;
    cursor: pointer;
    background: none;
    color: inherit;
    font: inherit;
  }

  button.choice {
    padding: 0 0.95em;
  }

  .choice:has(input:checked),
  .choice[aria-pressed='true'] {
    background: var(--accent-soft);
    border-color: var(--accent);
    font-weight: 600;
  }

  .choice input {
    margin: 0;
    accent-color: var(--accent);
  }

  .date {
    margin-top: 0.6rem;
    max-width: 16rem;
  }

  /* A show's season and episode, side by side. */
  .far {
    align-items: flex-start;
    gap: 0.75rem;
    margin-bottom: 0.35rem;
  }

  .far .field {
    width: 6.5rem;
  }

  .rating-row {
    align-items: center;
    gap: 0.6rem;
  }

  .details-h {
    margin: 0.4rem 0 -0.2rem;
    font-size: 1rem;
    border-top: 1px solid var(--border);
    padding-top: 0.9rem;
  }

  .other {
    margin-top: 0.5rem;
    max-width: 20rem;
  }

  textarea {
    resize: vertical;
  }
</style>
