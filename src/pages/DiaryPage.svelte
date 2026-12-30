<script lang="ts">
  import { onDestroy, tick } from 'svelte';
  import Icon from '../components/Icon.svelte';
  import PickMovie from '../components/PickMovie.svelte';
  import Poster from '../components/Poster.svelte';
  import StarRating from '../components/StarRating.svelte';
  import ViewingDialog from '../components/ViewingDialog.svelte';
  import { db } from '../lib/db';
  import {
    addDays,
    addMonths,
    countText,
    dayTitle,
    diaryEntries,
    entriesByDay,
    entriesByMonth,
    firstEntries,
    isDay,
    loggedMessage,
    monthGrid,
    monthTitle,
    shiftMonth,
    shortDay,
    weekday,
    weekdayNames,
    type DiaryEntry,
  } from '../lib/diary';
  import { epKey, epOf, episodesText, namesOf } from '../lib/episodes';
  import { router } from '../lib/router.svelte';
  import { countText as kindCount, isShow, progressText, yearsText } from '../lib/shows';
  import { library } from '../lib/store.svelte';
  import { toasts } from '../lib/toast.svelte';
  import type { Movie } from '../lib/types';
  import { formatDate, plural, today } from '../lib/util';
  import { activeViewing, editViewing, whereLine, type ViewingEdit } from '../lib/viewings';

  // The diary: what I watched, as a month calendar with a small poster on each day, or as a list by
  // month, newest first. The chosen day and the view are in the address (?d=2026-12-20&view=list),
  // so Back comes back to them. A day shows its viewings (open the movie, edit the viewing) and logs
  // another on it. Viewings in progress stay out until they end. A show's episodes are on their days
  // (one entry a show a day), and are changed on the show's page.
  type View = 'calendar' | 'list';
  const now = today();
  const view = $derived<View>(router.route.query.get('view') === 'list' ? 'list' : 'calendar');
  const weekStart = $derived(library.settings.weekStart ?? 1);

  function setView(v: View) {
    router.setQuery({ view: v === 'list' ? 'list' : undefined });
  }

  // ---- the chosen day ----
  // A tap writes it to the address at once. The arrow keys move it first and write it after a
  // pause: Safari refuses pages that change their address too often.
  const inAddress = $derived.by(() => {
    const d = router.route.query.get('d');
    return isDay(d) ? d : now;
  });
  let moving = $state<string | null>(null);
  const selected = $derived(moving ?? inAddress);
  const month = $derived(selected.slice(0, 7));
  let timer: ReturnType<typeof setTimeout> | undefined;
  onDestroy(() => clearTimeout(timer));

  function choose(d: string, later = false) {
    clearTimeout(timer);
    if (!later) return write(d);
    moving = d;
    timer = setTimeout(() => write(d), 400);
  }

  function write(d: string) {
    moving = null;
    // Today needs no address: #/diary is always today.
    const value = d === now ? null : d;
    if (value !== router.route.query.get('d')) router.setQuery({ d: value ?? undefined });
  }

  /** Previous or next month: its first day, or today in this month. */
  function step(n: number) {
    const m = addMonths(month, n);
    choose(m === now.slice(0, 7) ? now : `${m}-01`);
  }

  // The calendar is one stop for the Tab key: the arrows move between days, Home and End to the
  // ends of the week, Page Up and Page Down by a month.
  let grid: HTMLElement | undefined = $state();
  async function onkey(e: KeyboardEvent, d: string) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const intoWeek = (weekday(d) - weekStart + 7) % 7;
    const moves: Record<string, () => string> = {
      ArrowLeft: () => addDays(d, -1),
      ArrowRight: () => addDays(d, 1),
      ArrowUp: () => addDays(d, -7),
      ArrowDown: () => addDays(d, 7),
      Home: () => addDays(d, -intoWeek),
      End: () => addDays(d, 6 - intoWeek),
      PageUp: () => shiftMonth(d, -1),
      PageDown: () => shiftMonth(d, 1),
    };
    const move = moves[e.key];
    if (!move) return;
    e.preventDefault();
    const next = move();
    choose(next, true);
    await tick();
    grid?.querySelector<HTMLElement>(`[data-day="${next}"]`)?.focus();
  }

  // ---- what's in it ----
  const entries = $derived(diaryEntries(library.viewings, (id) => library.moviesById.get(id), library.episodeViewings));
  const byDay = $derived(entriesByDay(entries));
  const months = $derived(entriesByMonth(entries));
  const monthEntries = $derived(months.find((m) => m.month === month)?.entries ?? []);
  const dayEntries = $derived(byDay.get(selected) ?? []);
  const weeks = $derived(monthGrid(month, weekStart));
  const names = $derived(weekdayNames(weekStart));

  const cellLabel = (d: string, list: DiaryEntry[]) =>
    `${dayTitle(d)}${d === now ? ', today' : ''}${list.length ? `, ${kindCount(list.map((e) => e.movie))}` : ''}`;

  // Episode titles, from the lists kept on the device, for the shows with episodes in the diary.
  const listIds = $derived(
    [...new Set(entries.filter((e) => e.episodes.length && e.movie.tvmazeId).map((e) => e.movie.tvmazeId!))].sort((a, b) => a - b).join(','),
  );
  let titles = $state.raw(new Map<number, Map<string, string>>());
  $effect(() => {
    const ids = listIds ? listIds.split(',').map(Number) : [];
    db.episodeLists
      .bulkGet(ids)
      .then((lists) => {
        if (listIds === ids.join(',')) titles = new Map(lists.filter((l) => !!l).map((l) => [l.tvmazeId, namesOf(l)]));
      })
      .catch(() => {});
  });

  /** "Season 1, episodes 1–3", or with its title for one episode: "Season 2, episode 5 · Paper Moons". */
  function episodeLine(e: DiaryEntry): string {
    const text = episodesText(e.episodes.map(epOf));
    const one = new Set(e.episodes.map((v) => epKey(epOf(v))));
    const name = one.size === 1 && e.movie.tvmazeId ? titles.get(e.movie.tvmazeId)?.get([...one][0]) : undefined;
    return name ? `${text} · ${name}` : text;
  }

  // The list shows 100 viewings at a time (thousands may have come from an import).
  const STEP = 100;
  let limit = $state(STEP);
  const shown = $derived(firstEntries(months, limit));
  const notShown = $derived(Math.max(0, entries.length - limit));

  // ---- editing a viewing ----
  let editing = $state<DiaryEntry | null>(null);

  async function saveEdit(entry: DiaryEntry, e: ViewingEdit) {
    const undo = await library.saveViewing(editViewing(entry.viewing, e));
    toasts.show('Viewing saved.', 'info', undefined, { label: 'Undo', run: () => void undo() });
    // Moved to another day: the calendar follows it.
    if (view === 'calendar' && e.date && e.date !== selected) choose(e.date);
  }

  // ---- logging a viewing on the chosen day: pick the movie, then the viewing sheet ----
  let picking = $state(false);
  let logging = $state<Movie | null>(null);
  let logButton: HTMLButtonElement | undefined = $state();
  const active = $derived(logging ? activeViewing(library.viewingsOf(logging.id)) : undefined);

  function pick(m: Movie) {
    picking = false;
    logging = m;
  }

  function findNew(typed: string) {
    picking = false;
    router.go(`/add?on=${selected}${typed ? `&q=${encodeURIComponent(typed)}` : ''}`);
  }

  function stopLogging() {
    logging = null;
    // The sheet's opener has gone: back to the button that started it.
    void tick().then(() => logButton?.focus());
  }

  async function log(m: Movie, f: ViewingEdit) {
    const done = await library.setStatus(m, 'watched', { date: f.date, fields: f.details });
    if (!done) return;
    toasts.show(loggedMessage(m.title, f.date, now), 'info', undefined, { label: 'Undo', run: () => void done.undo() });
    if (f.date && f.date !== selected) choose(f.date);
  }
</script>

{#snippet entryRow(e: DiaryEntry, withDay: boolean)}
  {@const v = e.viewing}
  {@const where = whereLine(v)}
  {@const finished = isShow(e.movie) && !e.episodesOnly && !e.stopped}
  <li class="entry">
    {#if withDay}
      <span class="date">
        {#if isDay(v.date)}<span class="wd">{shortDay(v.date).slice(0, 3)}</span><span class="dn">{+v.date.slice(8, 10)}</span>{/if}
      </span>
    {/if}
    <a class="entry-link" href="#/movie/{e.movie.id}">
      <Poster movie={e.movie} width="44px" />
      <span class="text">
        <strong>{e.movie.title}</strong>
        {#if e.movie.year || isShow(e.movie)}<span class="small muted">{[isShow(e.movie) ? 'TV show' : '', yearsText(e.movie)].filter(Boolean).join(' · ')}</span>{/if}
        {#if e.episodes.length}
          <span class="small episodes"><Icon name="tv" size={14} /> <span>{episodeLine(e)}</span></span>
        {/if}
        {#if (!e.episodesOnly && v.rating) || e.rewatch || e.stopped || finished}
          <span class="small marks">
            {#if !e.episodesOnly && v.rating}<StarRating value={v.rating} size={13} />{/if}
            {#if finished}<span class="mark"><Icon name="check" size={14} /> Finished</span>{/if}
            {#if e.rewatch}<span class="mark"><Icon name="repeat" size={14} /> Rewatch</span>{/if}
            {#if e.stopped}
              {@const far = progressText(v, e.movie)}
              <span class="mark"><Icon name="stop" size={14} /> Didn’t finish{far ? ` at ${far}` : ''}</span>
            {/if}
          </span>
        {/if}
        {#if where && !e.episodesOnly}<span class="small muted">{where}</span>{/if}
      </span>
    </a>
    <!-- Episodes alone are ticked and unticked on the show's page. -->
    {#if !e.episodesOnly}
      <button
        type="button"
        class="btn ghost icon"
        aria-label="Edit viewing: {e.movie.title}{v.date ? `, ${formatDate(v.date)}` : ''}"
        onclick={() => (editing = e)}
      >
        <Icon name="edit" size={18} />
      </button>
    {/if}
  </li>
{/snippet}

<div class="head">
  <h1>Diary</h1>
  <span class="spacer"></span>
  <div class="view" role="group" aria-label="View">
    <button type="button" class="btn icon" class:on={view === 'calendar'} aria-pressed={view === 'calendar'} aria-label="Calendar" onclick={() => setView('calendar')}>
      <Icon name="calendar" size={18} />
    </button>
    <button type="button" class="btn icon" class:on={view === 'list'} aria-pressed={view === 'list'} aria-label="List" onclick={() => setView('list')}>
      <Icon name="list" size={18} />
    </button>
  </div>
</div>

{#if view === 'calendar'}
  <div class="cal">
    <div class="month-side">
      <div class="nav">
        <button type="button" class="btn ghost icon" aria-label="Previous month" onclick={() => step(-1)}><Icon name="back" /></button>
        <h2 aria-live="polite">{monthTitle(month)}</h2>
        <button type="button" class="btn ghost icon next" aria-label="Next month" onclick={() => step(1)}><Icon name="back" /></button>
        <span class="spacer"></span>
        <button type="button" class="btn small" onclick={() => choose(now)}>Today</button>
      </div>
      <p class="flat small muted count">{countText(monthEntries)}</p>
      {#if !entries.length}
        <p class="flat small muted">Your diary is empty. Tap a day to log what you watched on it; viewings logged on a movie’s page show here too.</p>
      {/if}

      <div class="grid" role="grid" aria-label={monthTitle(month)} bind:this={grid}>
        <div class="days" role="row">
          {#each names as name (name)}
            <span class="dow" role="columnheader" aria-label={name}>{name.slice(0, 3)}</span>
          {/each}
        </div>
        {#each weeks as week (week[0])}
          <div class="days" role="row">
            {#each week as d (d)}
              {@const list = byDay.get(d) ?? []}
              <button
                type="button"
                role="gridcell"
                class="day"
                class:other={!d.startsWith(month)}
                class:today={d === now}
                class:sel={d === selected}
                aria-selected={d === selected}
                tabindex={d === selected ? 0 : -1}
                data-day={d}
                aria-label={cellLabel(d, list)}
                onclick={() => choose(d)}
                onkeydown={(e) => onkey(e, d)}
              >
                <span class="n" aria-hidden="true">{+d.slice(8)}</span>
                {#if list.length}
                  <span class="pic" aria-hidden="true">
                    <Poster movie={list[0].movie} width="100%" />
                    {#if list.length > 1}<span class="more">+{list.length - 1}</span>{/if}
                  </span>
                {/if}
              </button>
            {/each}
          </div>
        {/each}
      </div>
    </div>

    <section class="card agenda" aria-labelledby="day-h">
      <h3 id="day-h">{dayTitle(selected)}{selected === now ? ' · Today' : ''}</h3>
      {#if dayEntries.length}
        <ul class="entries" aria-label="Watched on {dayTitle(selected)}">
          {#each dayEntries as e (e.viewing.id)}{@render entryRow(e, false)}{/each}
        </ul>
      {:else}
        <p class="flat small muted">{selected > now ? 'This day hasn’t come yet.' : 'Nothing logged on this day.'}</p>
      {/if}
      {#if selected <= now}
        <p class="flat">
          <button type="button" class="btn" bind:this={logButton} onclick={() => (picking = true)}>
            <Icon name="plus" size={18} /> Log a viewing on this day
          </button>
        </p>
      {/if}
    </section>
  </div>
{:else if !entries.length}
  <p class="muted">Your diary is empty. Movies you watch show here by month, once you log a viewing on a movie’s page or on a day in the calendar.</p>
{:else}
  {#each shown as m (m.month)}
    {@const id = `m-${m.month || 'unknown'}`}
    <section class="month" aria-labelledby={id}>
      <div class="month-head">
        <h2 {id}>{m.month ? monthTitle(m.month) : 'Day not known'}</h2>
        <span class="small muted">{countText(m.all)}</span>
      </div>
      <ul class="entries">
        {#each m.entries as e (e.viewing.id)}{@render entryRow(e, true)}{/each}
      </ul>
    </section>
  {/each}
  {#if notShown}
    <p class="more-months">
      <button type="button" class="btn" onclick={() => (limit += STEP)}>Show older ({plural(notShown, 'viewing')} more)</button>
    </p>
  {/if}
{/if}

<!-- The sheet hides the month on a phone: the year, when it isn't this one. -->
<PickMovie
  open={picking}
  day={dayTitle(selected, selected.slice(0, 4) !== now.slice(0, 4))}
  onpick={pick}
  onnew={findNew}
  onclose={() => (picking = false)}
/>

<ViewingDialog
  open={logging !== null}
  mode="watched"
  date={selected}
  finishing={!!active}
  viewing={active}
  runtime={logging?.runtimeMinutes}
  show={isShow(logging ?? undefined) ? logging! : undefined}
  movieTitle={logging?.title ?? ''}
  onclose={stopLogging}
  onsave={(f) => {
    const m = logging;
    stopLogging();
    if (m) void log(m, f);
  }}
/>

<ViewingDialog
  open={editing !== null}
  mode="edit"
  viewing={editing?.viewing}
  runtime={editing?.movie.runtimeMinutes}
  show={isShow(editing?.movie) ? editing!.movie : undefined}
  movieTitle={editing?.movie.title ?? ''}
  onclose={() => (editing = null)}
  onsave={(f) => {
    const e = editing;
    editing = null;
    if (e) void saveEdit(e, f);
  }}
/>

<style>
  .head {
    display: flex;
    align-items: center;
    gap: 0.6rem;
  }

  .spacer {
    flex: 1;
  }

  .view {
    display: inline-flex;
    border: 1px solid var(--field-border);
    border-radius: var(--radius-sm);
    overflow: hidden;
  }

  .view .btn {
    border: none;
    border-radius: 0;
  }

  .view .on {
    background: var(--accent-soft);
    color: var(--accent);
  }

  .cal {
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
    margin-top: 0.6rem;
  }

  /* Wide screens: the chosen day beside the month. */
  @media (min-width: 1100px) {
    .cal {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 340px;
      align-items: start;
      gap: 1.25rem;
    }
  }

  .nav {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.15rem;
  }

  .nav h2 {
    margin: 0;
    font-size: 1.15rem;
    min-width: 8.6em;
    text-align: center;
  }

  .next :global(svg) {
    transform: scaleX(-1);
  }

  .count {
    margin: 0.1rem 0 0.6rem;
  }

  .grid {
    display: flex;
    flex-direction: column;
    gap: 3px;
    margin-top: 0.4rem;
  }

  .days {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 3px;
  }

  .dow {
    padding: 0.15rem 0;
    text-align: center;
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--text-2);
  }

  .day {
    min-width: 0;
    min-height: 72px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
    padding: 3px 2px 6px;
    border: 1px solid transparent;
    border-radius: 8px;
    background: var(--surface);
    color: var(--text);
    font: inherit;
    cursor: pointer;
  }

  .day.other {
    background: transparent;
    color: var(--text-2);
  }

  .day.other .pic {
    opacity: 0.6;
  }

  .day.sel {
    border-color: var(--accent);
    box-shadow: inset 0 0 0 1px var(--accent);
  }

  .n {
    min-width: 1.55rem;
    height: 1.55rem;
    display: inline-grid;
    place-items: center;
    border-radius: 999px;
    font-size: 0.8rem;
    font-weight: 600;
  }

  .day.today .n {
    background: var(--accent);
    color: var(--accent-contrast);
  }

  .pic {
    position: relative;
    width: clamp(26px, 78%, 60px);
  }

  .more {
    position: absolute;
    right: -6px;
    bottom: -6px;
    min-width: 1.3rem;
    padding: 0 0.25rem;
    border-radius: 999px;
    background: var(--accent);
    color: var(--accent-contrast);
    font-size: 0.7rem;
    font-weight: 700;
    line-height: 1.3rem;
    text-align: center;
  }

  .agenda {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .agenda h3 {
    margin: 0;
    font-size: 1.05rem;
  }

  .entries {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .entries li + li {
    border-top: 1px solid var(--border);
  }

  .entry {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .entry-link {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.55rem 0;
    color: var(--text);
    text-decoration: none;
  }

  .text {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
  }

  .text strong {
    overflow-wrap: anywhere;
  }

  .marks {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.15rem 0.6rem;
  }

  .mark {
    display: inline-flex;
    align-items: center;
    gap: 0.25em;
  }

  .episodes {
    display: flex;
    align-items: baseline;
    gap: 0.3em;
  }

  .episodes :global(svg) {
    flex: none;
    align-self: center;
  }

  .date {
    flex: none;
    width: 2.3rem;
    display: flex;
    flex-direction: column;
    align-items: center;
    line-height: 1.15;
  }

  .wd {
    font-size: 0.72rem;
    color: var(--text-2);
  }

  .dn {
    font-size: 1.15rem;
    font-weight: 700;
  }

  .month {
    margin-top: 1.1rem;
  }

  .month-head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.2rem 0.7rem;
    padding-bottom: 0.3rem;
    border-bottom: 1px solid var(--border);
  }

  .month-head h2 {
    margin: 0;
    font-size: 1.15rem;
  }

  .more-months {
    margin: 1rem 0 0;
  }
</style>
