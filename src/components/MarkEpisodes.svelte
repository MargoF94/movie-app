<script lang="ts">
  import { untrack } from 'svelte';
  import { compareEp, dayWords, epKey, epOfInfo, markedMessage, seasonRows, type EpisodeInfo, type EpisodeList } from '../lib/episodes';
  import { library } from '../lib/store.svelte';
  import { sync } from '../lib/sync.svelte';
  import { toasts } from '../lib/toast.svelte';
  import type { Movie } from '../lib/types';
  import { formatDate, plural, today, toDateString } from '../lib/util';
  import Modal from './Modal.svelte';

  // Marks several episodes of a show as watched at once: "episodes 1 to 4 today", "all of season 1,
  // the day not known". The ones already ticked stay as they are.
  let {
    open,
    show,
    list,
    episodes,
    seen,
    season = undefined,
    next = undefined,
    onclose,
  }: {
    open: boolean;
    show: Movie;
    list?: EpisodeList;
    episodes: EpisodeInfo[];
    seen: Set<string>;
    /** Opened from a season: from its first episode not ticked to its last. */
    season?: number;
    /** Otherwise from the next episode to the end of its season. */
    next?: EpisodeInfo;
    onclose: () => void;
  } = $props();

  const uid = $props.id();
  const formId = `${uid}-form`;
  type Day = 'today' | 'yesterday' | 'other' | 'unknown';
  const DAYS: { value: Day; label: string }[] = [
    { value: 'today', label: 'Today' },
    { value: 'yesterday', label: 'Yesterday' },
    { value: 'other', label: 'Another day' },
    { value: 'unknown', label: 'I don’t remember' },
  ];
  const yesterday = () => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return toDateString(d);
  };

  let from = $state('');
  let to = $state('');
  let day = $state<Day>('today');
  let otherDate = $state('');
  let error = $state('');
  let saving = $state(false);

  const rows = $derived(seasonRows(episodes, seen, list));
  const byKey = $derived(new Map(episodes.map((e) => [epKey(epOfInfo(e)), e])));
  const unseen = (e: EpisodeInfo) => !seen.has(epKey(epOfInfo(e)));

  $effect(() => {
    if (!open) return;
    untrack(() => {
      const inSeason = season === undefined ? undefined : episodes.filter((e) => e.season === season);
      const first = inSeason ? (inSeason.find(unseen) ?? inSeason[0]) : (next ?? episodes.find(unseen) ?? episodes[0]);
      const last = first && episodes.filter((e) => e.season === first.season).at(-1);
      from = first ? epKey(epOfInfo(first)) : '';
      to = last ? epKey(epOfInfo(last)) : '';
      day = 'today';
      otherDate = '';
      error = '';
    });
  });

  /** The episodes from one to the other, whichever way round they were chosen. */
  const range = $derived.by(() => {
    const a = byKey.get(from);
    const b = byKey.get(to);
    if (!a || !b) return [];
    const [lo, hi] = compareEp(epOfInfo(a), epOfInfo(b)) <= 0 ? [epOfInfo(a), epOfInfo(b)] : [epOfInfo(b), epOfInfo(a)];
    return episodes.filter((e) => compareEp(epOfInfo(e), lo) >= 0 && compareEp(epOfInfo(e), hi) <= 0);
  });
  const toMark = $derived(range.filter(unseen));
  // The season too: a closed dropdown doesn't show its group.
  const label = (e: EpisodeInfo) => `Season ${e.season}, episode ${e.number}${e.name ? ` · ${e.name}` : ''}`;

  async function save(e: Event) {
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
    if (!toMark.length) {
      error = 'You’ve already ticked all of these.';
      return;
    }
    saving = true;
    if (!sync.settled) await sync.fresh();
    const r = await library.markEpisodes(show, toMark.map(epOfInfo), { date, skipSeen: true, list });
    saving = false;
    onclose();
    if (!r) return;
    const what = `Marked ${plural(r.logged, 'episode')} as watched${dayWords(date, today(), yesterday(), formatDate)}`;
    toasts.show(markedMessage(what, show.title, r), 'info', undefined, { label: 'Undo', run: () => void r.undo() });
  }
</script>

<Modal {open} title="Mark episodes as watched" {onclose}>
  <form id={formId} class="stack" onsubmit={save} novalidate>
    <p class="flat muted">{show.title}</p>
    <div class="range">
      <div class="field">
        <label class="label" for="{uid}-from">From</label>
        <select id="{uid}-from" bind:value={from}>
          {#each rows as r (r.number)}
            <optgroup label="Season {r.number}">
              {#each r.episodes as e (e.number)}
                <option value={epKey(epOfInfo(e))}>{label(e)}</option>
              {/each}
            </optgroup>
          {/each}
        </select>
      </div>
      <div class="field">
        <label class="label" for="{uid}-to">To</label>
        <select id="{uid}-to" bind:value={to}>
          {#each rows as r (r.number)}
            <optgroup label="Season {r.number}">
              {#each r.episodes as e (e.number)}
                <option value={epKey(epOfInfo(e))}>{label(e)}</option>
              {/each}
            </optgroup>
          {/each}
        </select>
      </div>
    </div>

    <fieldset>
      <legend class="label">When did you watch them?</legend>
      <div class="choices">
        {#each DAYS as d (d.value)}
          <label class="choice"><input type="radio" name="{uid}-day" value={d.value} bind:group={day} /> {d.label}</label>
        {/each}
      </div>
      {#if day === 'other'}
        <label class="field date">
          <span>Day</span>
          <input type="date" bind:value={otherDate} max={today()} />
        </label>
      {/if}
    </fieldset>

    <p class="flat small muted" aria-live="polite">
      {#if toMark.length}
        {plural(toMark.length, 'episode')} to mark.{range.length > toMark.length ? ' The ones you’ve already ticked stay as they are.' : ''}
      {:else}
        You’ve already ticked all of these.
      {/if}
    </p>
    {#if error}<p class="flat error" role="alert">{error}</p>{/if}
  </form>
  {#snippet footer()}
    <button type="button" class="btn ghost" onclick={onclose}>Cancel</button>
    <button type="submit" class="btn primary" form={formId} disabled={saving}>
      {toMark.length ? `Mark ${plural(toMark.length, 'episode')}` : 'Mark as watched'}
    </button>
  {/snippet}
</Modal>

<style>
  .range {
    display: grid;
    grid-template-columns: 1fr;
    gap: 0.75rem;
  }

  @media (min-width: 560px) {
    .range {
      grid-template-columns: 1fr 1fr;
    }
  }

  select {
    width: 100%;
  }

  fieldset {
    border: 0;
    margin: 0;
    padding: 0;
  }

  legend {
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
