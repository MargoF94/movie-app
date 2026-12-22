<script lang="ts">
  import type { Viewing, ViewingOutcome } from '../lib/types';
  import { formatDate, today, toDateString } from '../lib/util';
  import Modal from './Modal.svelte';

  // Asks when a movie was watched (or stopped), or edits one viewing: how it went, the day
  // (today, yesterday, another day, or not known) and, when not finished, how far I got.
  let {
    open,
    mode,
    finishing = false,
    viewing = undefined,
    runtime = undefined,
    movieTitle,
    onsave,
    onclose,
  }: {
    open: boolean;
    /** watched / stopped: changing the status; edit: one viewing, how it went too. */
    mode: 'watched' | 'stopped' | 'edit';
    /** Finishing or stopping the viewing in progress. */
    finishing?: boolean;
    viewing?: Viewing;
    runtime?: number;
    movieTitle: string;
    onsave: (fields: { outcome?: ViewingOutcome; date?: string; minutes?: number }) => void;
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
  let error = $state('');

  // Start from the viewing (or today) each time it opens.
  $effect(() => {
    if (!open) return;
    const v = viewing;
    outcome = mode === 'stopped' ? 'stopped' : mode === 'watched' ? 'finished' : (v?.outcome ?? 'finished');
    const date = mode === 'edit' ? v?.date : today();
    // A local first: reading `day` here would start this again at every choice.
    const start: Day = !date ? 'unknown' : date === today() ? 'today' : date === yesterday() ? 'yesterday' : 'other';
    day = start;
    otherDate = start === 'other' ? date! : '';
    minutes = mode === 'edit' && v?.stoppedAtMinutes !== undefined ? String(v.stoppedAtMinutes) : '';
    error = '';
  });

  const title = $derived(
    mode === 'edit' ? 'Edit viewing' : mode === 'stopped' ? 'Didn’t finish' : finishing ? 'When did you finish it?' : 'When did you watch it?',
  );
  const dayQuestion = $derived(
    outcome === 'watching' ? 'When did you start?' : outcome === 'stopped' ? 'When did you stop?' : 'When did you watch it?',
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
    if (showMinutes && minutes.trim()) {
      got = Number(minutes);
      if (!Number.isInteger(got) || got < 0) {
        error = 'Minutes should be a whole number, such as 45.';
        return;
      }
    }
    onsave({ outcome: outcome === 'finished' ? undefined : outcome, date, minutes: got });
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

    {#if showMinutes}
      <label class="field">
        <span>{outcome === 'watching' ? 'How far are you? (minutes, optional)' : 'How far did you get? (minutes, optional)'}</span>
        <input bind:value={minutes} inputmode="numeric" autocomplete="off" maxlength="4" />
        {#if runtime}<span class="small muted">It runs {runtime} min.</span>{/if}
      </label>
    {/if}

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
  }

  .choice:has(input:checked) {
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
</style>
