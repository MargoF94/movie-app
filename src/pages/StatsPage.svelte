<script lang="ts">
  import BarList from '../components/charts/BarList.svelte';
  import ColumnChart, { type ColumnSeries } from '../components/charts/ColumnChart.svelte';
  import StatTile from '../components/charts/StatTile.svelte';
  import GoalCard from '../components/GoalCard.svelte';
  import Icon from '../components/Icon.svelte';
  import { goalYear } from '../lib/goals';
  import { isDay } from '../lib/diary';
  import { router } from '../lib/router.svelte';
  import {
    computeStats,
    customPeriod,
    hoursText,
    isAllTime,
    periodText,
    PRESETS,
    presetPeriod,
    starLabel,
    type Period,
    type PresetId,
    type Unit,
  } from '../lib/stats';
  import { library } from '../lib/store.svelte';
  import { formatNumber, plural, ratingText, today } from '../lib/util';

  // Stats for a period, as Reading Log's: the period's buttons on top (kept in the address, so Back
  // returns to the same one), the numbers, then charts and top lists. All worked out on the device
  // from what's saved there (stats.ts says what counts), so it works offline.

  const now = today();
  const q = $derived(router.route.query);
  // An unknown value (an old or mistyped link) shows This year.
  const preset = $derived.by<PresetId | 'custom'>(() => {
    const p = q.get('p');
    return p === 'custom' || PRESETS.some((x) => x.id === p) ? (p as PresetId | 'custom') : 'this-year';
  });
  const period = $derived<Period>(preset === 'custom' ? customPeriod(q.get('from'), q.get('to')) : presetPeriod(preset, now));
  const stats = $derived(
    computeStats(
      {
        // Movies only for now: TV shows come to Stats in a later step.
        movies: library.films,
        viewings: library.filmViewings,
        people: library.peopleById,
        genreName: (id) => library.genresById.get(id)?.name,
      },
      period,
      now,
    ),
  );

  function choose(p: PresetId | 'custom') {
    if (p !== 'custom') {
      router.setQuery({ p: p === 'this-year' ? undefined : p, from: undefined, to: undefined });
      return;
    }
    // Start from the period on screen, so neither date is empty.
    const first = library.filmViewings.find((v) => isDay(v.date))?.date;
    const from = period.from ?? (first && first < now ? first : `${now.slice(0, 4)}-01-01`);
    const to = period.to && period.to < now ? period.to : now;
    router.setQuery({ p, from, to });
  }

  const UNIT_WORD: Record<Unit, string> = { day: 'day', month: 'month', year: 'year' };
  const UNIT_HEAD: Record<Unit, string> = { day: 'Day', month: 'Month', year: 'Year' };

  const watchedSeries = $derived<ColumnSeries[]>([
    { name: 'New', color: 'var(--series-1)', values: stats.buckets.map((b) => b.fresh) },
    { name: 'Rewatch', color: 'var(--series-2)', values: stats.buckets.map((b) => b.rewatch) },
  ]);
  const watchedCaption = $derived(
    `Each time you watched a movie to the end.${stats.unbucketed ? ` ${plural(stats.unbucketed, 'viewing')} without a day ${stats.unbucketed === 1 ? 'isn’t' : 'aren’t'} shown.` : ''}`,
  );

  const anyTop = $derived(
    [stats.directors, stats.actors, stats.genres, stats.countries, stats.languages, stats.decades].some((l) => l.length > 0),
  );
  // The goal of the year being looked at (this year when the period spans more than one).
  const goalOf = $derived(goalYear(period, now));
  const showGoal = $derived(goalOf >= +now.slice(0, 4) || !!library.goal(goalOf));
  const showing = $derived(isAllTime(period) ? 'everything you’ve logged' : periodText(period, now));
  const verb = (n: number, one: string, many: string) => (n === 1 ? one : many);
</script>

<h1>Stats</h1>

{#if library.hasShows}
  <p class="small muted flat shows-note"><Icon name="tv" size={16} /> Stats count movies only for now. TV shows will join them later.</p>
{/if}

{#if !library.filmViewings.length}
  <p class="empty">Nothing to count yet. Log a viewing on a movie’s page, and your numbers and charts appear here.</p>
{:else}
  <div class="periods" role="group" aria-label="Period">
    {#each PRESETS as p (p.id)}
      <button type="button" class="chip" class:on={preset === p.id} aria-pressed={preset === p.id} onclick={() => choose(p.id)}>
        {p.label}
      </button>
    {/each}
    <button type="button" class="chip" class:on={preset === 'custom'} aria-pressed={preset === 'custom'} onclick={() => choose('custom')}>
      Custom dates
    </button>
  </div>
  {#if preset === 'custom'}
    <div class="custom">
      <label class="field">
        <span>From</span>
        <input type="date" value={period.from ?? ''} max={period.to} onchange={(e) => router.setQuery({ from: e.currentTarget.value || undefined })} />
      </label>
      <label class="field">
        <span>To</span>
        <input type="date" value={period.to ?? ''} min={period.from} onchange={(e) => router.setQuery({ to: e.currentTarget.value || undefined })} />
      </label>
    </div>
  {/if}
  <p class="small muted showing" aria-live="polite">Showing {showing}</p>

  {#if showGoal}
    <div class="goal"><GoalCard year={goalOf} /></div>
  {/if}

  <dl class="numbers">
    <StatTile big label="Movies watched" value={formatNumber(stats.movies)} sub="watched to the end" />
    <StatTile
      label="Times watched"
      value={formatNumber(stats.times)}
      sub="{formatNumber(stats.fresh)} new · {plural(stats.rewatches, 'rewatch', 'rewatches')}"
    />
    <StatTile label="Hours watched" value={hoursText(stats.minutes)} />
    <StatTile label="Didn’t finish" value={formatNumber(stats.stopped)} sub="stopped part way" />
    <StatTile
      label="Average rating"
      value={stats.average !== undefined ? stats.average.toFixed(1) : '—'}
      sub={stats.rated ? `out of 5, from ${plural(stats.rated, 'movie')}` : 'no ratings in this period'}
    />
  </dl>

  {#if stats.undated}
    <p class="small muted note">
      {plural(stats.undated, 'viewing')}
      {verb(stats.undated, 'has', 'have')} no day, so {verb(stats.undated, 'it counts', 'they count')} only in All time. You can add the
      day on the movie’s page.
    </p>
  {/if}
  {#if stats.noRuntime}
    <p class="small muted note">
      {plural(stats.noRuntime, 'movie')} you watched {verb(stats.noRuntime, 'has', 'have')} no running time, so
      {verb(stats.noRuntime, 'it adds', 'they add')} no hours. You can add it in the movie’s Edit details.
    </p>
  {/if}

  <div class="charts">
    <section class="card">
      <ColumnChart
        title="Watched each {UNIT_WORD[stats.unit]}"
        first={UNIT_HEAD[stats.unit]}
        labels={stats.buckets.map((b) => b.label)}
        tiny={stats.buckets.map((b) => b.tiny)}
        long={stats.buckets.map((b) => b.long)}
        series={watchedSeries}
        caption={watchedCaption}
      />
    </section>
    <section class="card">
      <ColumnChart
        title="Your ratings"
        first="Rating"
        labels={stats.ratings.map((r) => starLabel(r.value))}
        long={stats.ratings.map((r) => ratingText(r.value))}
        series={[{ name: 'Movies', color: 'var(--series-1)', values: stats.ratings.map((r) => r.count) }]}
        caption="Movies you watched, by the rating you gave that day, or your rating now."
        empty="No ratings in this period."
      />
    </section>
  </div>

  {#if anyTop}
    <h2 class="group">Most watched</h2>
    <p class="small muted lead">How many of the movies you watched have each, ten at most.</p>
    <div class="charts">
      {#if stats.directors.length}<BarList title="Directors" rows={stats.directors} />{/if}
      {#if stats.actors.length}<BarList title="Actors" rows={stats.actors} />{/if}
      {#if stats.genres.length}<BarList title="Genres" rows={stats.genres} />{/if}
      {#if stats.countries.length}<BarList title="Countries" rows={stats.countries} />{/if}
      {#if stats.languages.length}<BarList title="Languages" rows={stats.languages} />{/if}
      {#if stats.decades.length}<BarList title="Decades" rows={stats.decades} />{/if}
    </div>
  {/if}

  {#if stats.places.length}
    <h2 class="group">Where you watched</h2>
    <p class="small muted lead">
      Each time you watched a movie to the end.
      {#if stats.unplaced}{plural(stats.unplaced, 'viewing')} {verb(stats.unplaced, 'doesn’t', 'don’t')} say where.{/if}
    </p>
    <div class="charts">
      <BarList title="Places" rows={stats.places} one="time" />
      {#if stats.services.length}<BarList title="Streaming services" rows={stats.services} one="time" />{/if}
      {#if stats.channels.length}<BarList title="TV channels" rows={stats.channels} one="time" />{/if}
      {#if stats.cinemas.length}<BarList title="Cinemas" rows={stats.cinemas} one="time" />{/if}
    </div>
  {/if}
{/if}

<style>
  .shows-note {
    display: flex;
    gap: 0.4rem;
    align-items: center;
    margin-bottom: 0.75rem;
  }

  .periods {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
    margin: 0.2rem 0 0;
  }

  /* As the Library's sort and filter choices. */
  .chip {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    padding: 0 0.9rem;
    border-radius: 999px;
    border: 1px solid var(--field-border);
    background: var(--surface);
    color: var(--text);
    font: inherit;
    font-size: 0.92rem;
    line-height: 1.2;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .chip.on {
    border-color: var(--accent);
    background: var(--accent-soft);
    font-weight: 600;
  }

  .custom {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
    margin: 0.75rem 0 0;
  }

  .custom .field {
    width: 11rem;
  }

  .showing {
    margin: 0.75rem 0 0.9rem;
  }

  .goal {
    margin: 0 0 0.9rem;
  }

  .numbers {
    display: grid;
    gap: 0.6rem;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    margin: 0 0 0.9rem;
  }

  .numbers > :global(.big) {
    grid-column: 1 / -1;
  }

  @media (min-width: 700px) {
    .numbers {
      grid-template-columns: minmax(0, 1.3fr) repeat(2, minmax(0, 1fr));
    }

    .numbers > :global(.big) {
      grid-column: 1;
      grid-row: 1 / span 2;
      justify-content: center;
    }
  }

  .note {
    margin: -0.2rem 0 0.9rem;
  }

  .charts {
    display: grid;
    gap: 0.8rem;
    grid-template-columns: minmax(0, 1fr);
  }

  @media (min-width: 900px) {
    .charts {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  .group {
    margin: 1.8rem 0 0.15rem;
  }

  .lead {
    margin: 0 0 0.7rem;
  }
</style>
