<script lang="ts">
  // A year's goal, as in Reading Log's GoalsCard: a bar for movies (and for hours, if set) with the
  // pace, and a sheet to set, change or remove it. On Stats (the period's year) and on Home (this year).
  // It counts as Stats counts that year (goals.ts).
  import Icon from './Icon.svelte';
  import Meter from './charts/Meter.svelte';
  import Modal from './Modal.svelte';
  import { goalMeters, parseTarget, yearTotals } from '../lib/goals';
  import { library } from '../lib/store.svelte';
  import { sync } from '../lib/sync.svelte';
  import { toasts } from '../lib/toast.svelte';
  import { today } from '../lib/util';

  let { year }: { year: number } = $props();

  const uid = $props.id();
  const now = today();
  const goal = $derived(library.goal(year));
  // Movies only, as Stats (TV shows come later).
  const totals = $derived(yearTotals(library.films, library.filmViewings, year));
  const meters = $derived(goal ? goalMeters(goal, totals, now) : []);

  // ---- setting it ----
  let editing = $state(false);
  let preparing = $state(false);
  let movies = $state('');
  let hours = $state('');
  const moviesIn = $derived(parseTarget(movies));
  const hoursIn = $derived(parseTarget(hours));
  const empty = $derived(moviesIn.value === undefined && hoursIn.value === undefined);
  // With no numbers, Save takes an existing goal away; with no goal, there's nothing to save.
  const canSave = $derived(!moviesIn.problem && !hoursIn.problem && !(empty && !goal));

  /** A goal is one record: just after opening the app, another device's newer change to it may be on its way. */
  async function startEdit() {
    if (!sync.settled) {
      preparing = true;
      try {
        await sync.fresh();
      } finally {
        preparing = false;
      }
    }
    movies = goal?.movies ? String(goal.movies) : '';
    hours = goal?.hours ? String(goal.hours) : '';
    editing = true;
  }

  async function save(e?: Event) {
    e?.preventDefault();
    if (!canSave) return;
    const had = !!goal;
    editing = false;
    try {
      const undo = await library.saveGoal(year, { movies: moviesIn.value, hours: hoursIn.value });
      const done = empty ? `Removed the ${year} goal.` : had ? `Saved the ${year} goal.` : `Set a goal for ${year}.`;
      toasts.show(done, 'info', undefined, { label: 'Undo', run: () => void undo() });
    } catch (err) {
      toasts.show(`Couldn’t save: ${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  }

  async function remove() {
    movies = '';
    hours = '';
    await save();
  }
</script>

<section class="card goal" aria-labelledby="{uid}-h">
  <div class="head">
    <h2 id="{uid}-h">{year} goal</h2>
    <button
      type="button"
      class="btn ghost small"
      onclick={startEdit}
      disabled={preparing}
      aria-label={preparing ? undefined : goal ? `Edit the ${year} goal` : `Set a goal for ${year}`}
    >
      <Icon name={goal ? 'edit' : 'target'} size={16} />
      {preparing ? 'Getting the latest…' : goal ? 'Edit' : 'Set a goal'}
    </button>
  </div>
  {#if goal}
    <div class="meters" style:--n={meters.length}>
      {#each meters as m (m.key)}
        <Meter label={m.label} done={m.done} target={m.target} doneText={m.doneText} targetText={m.targetText} valueText={m.valueText} note={m.note} />
      {/each}
    </div>
  {:else}
    <p class="small muted">
      No goal yet. Every movie you watch to the end in {year} counts towards it, once.
    </p>
  {/if}
</section>

<Modal open={editing} title="{year} goal" onclose={() => (editing = false)}>
  <form id="{uid}-form" class="stack" onsubmit={save}>
    <div class="field">
      <label class="label" for="{uid}-movies">Movies to watch</label>
      <input
        id="{uid}-movies"
        bind:value={movies}
        inputmode="numeric"
        autocomplete="off"
        placeholder="e.g. 50"
        aria-invalid={moviesIn.problem ? 'true' : undefined}
        aria-describedby="{uid}-movies-hint"
      />
      <span class="small {moviesIn.problem ? '' : 'muted'}" id="{uid}-movies-hint" role={moviesIn.problem ? 'alert' : undefined}>
        {moviesIn.problem || 'Each movie counts once, so a rewatch doesn’t add to it.'}
      </span>
    </div>
    <div class="field">
      <label class="label" for="{uid}-hours">Hours to watch <span class="muted">(optional)</span></label>
      <input
        id="{uid}-hours"
        bind:value={hours}
        inputmode="numeric"
        autocomplete="off"
        placeholder="e.g. 100"
        aria-invalid={hoursIn.problem ? 'true' : undefined}
        aria-describedby="{uid}-hours-hint"
      />
      <span class="small {hoursIn.problem ? '' : 'muted'}" id="{uid}-hours-hint" role={hoursIn.problem ? 'alert' : undefined}>
        {hoursIn.problem || 'Every viewing counts, rewatches too, and the part of a movie you stopped.'}
      </span>
    </div>
    {#if goal && empty && !moviesIn.problem && !hoursIn.problem}
      <p class="small" role="status">With no numbers, Save removes the goal.</p>
    {/if}
  </form>
  {#snippet footer()}
    {#if goal}
      <button type="button" class="btn ghost danger remove" onclick={remove}><Icon name="trash" size={18} /> Remove</button>
    {/if}
    <button type="button" class="btn ghost" onclick={() => (editing = false)}>Cancel</button>
    <button type="submit" form="{uid}-form" class="btn primary" disabled={!canSave}>Save</button>
  {/snippet}
</Modal>

<style>
  .head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    margin: -0.35rem 0 0.6rem;
  }

  h2 {
    margin: 0;
    font-size: 1.1rem;
  }

  .meters {
    display: grid;
    gap: 1rem;
  }

  @media (min-width: 700px) {
    .meters {
      grid-template-columns: repeat(var(--n), minmax(0, 1fr));
      gap: 1.5rem;
    }
  }

  p {
    margin: 0;
  }

  .remove {
    margin-right: auto;
  }
</style>
