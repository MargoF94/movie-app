<script module lang="ts">
  /** Shows TVmaze didn't have, this session: not asked again until the app is opened again. */
  const missing = new Set<string>();
</script>

<script lang="ts">
  import { untrack } from 'svelte';
  import { db } from '../lib/db';
  import {
    allEpisodes,
    changedElsewhere,
    epKey,
    epOfInfo,
    epText,
    markedMessage,
    nextEpisode,
    sameEp,
    seasonRows,
    seenKeys,
    type EpisodeInfo,
    type EpisodeList,
  } from '../lib/episodes';
  import { progressOf } from '../lib/shows';
  import { library } from '../lib/store.svelte';
  import { sync } from '../lib/sync.svelte';
  import { toasts } from '../lib/toast.svelte';
  import { loadEpisodes, tvmazeUrl } from '../lib/tvmaze';
  import type { Movie } from '../lib/types';
  import { formatDate, today } from '../lib/util';
  import { activeViewing } from '../lib/viewings';
  import Icon from './Icon.svelte';
  import MarkEpisodes from './MarkEpisodes.svelte';

  // A TV show's seasons on its page: the next episode to watch, then each season with its episodes
  // to tick (see episodes.ts). The episode list comes from TVmaze and is kept on the device; until
  // it arrives, the episodes are numbered from the counts the show keeps.
  let { movie }: { movie: Movie } = $props();

  const MISSING = 'TVmaze doesn’t seem to have this show, so there’s no episode list.';

  let list = $state<EpisodeList | undefined>();
  let loading = $state(false);
  let note = $state('');
  let checking = $state(false);

  async function refresh(force = false) {
    const m = movie;
    if (!force && missing.has(m.id)) {
      note = MISSING;
      return;
    }
    loading = true;
    const r = await loadEpisodes(m, {
      read: (id) => db.episodeLists.get(id),
      keep: (l) => db.episodeLists.put($state.snapshot(l)),
      online: navigator.onLine,
      now: new Date(),
      force,
    });
    if (m.id !== movie.id) return;
    loading = false;
    if (r.state === 'missing') {
      missing.add(m.id);
      list = undefined;
      note = MISSING;
      return;
    }
    list = r.list;
    note = r.state === 'failed' ? r.message : '';
    if (r.state === 'ready') {
      // Saving changes the show: wait for newer changes from other devices first.
      if (!sync.settled) await sync.fresh();
      const fresh = library.movie(m.id);
      if (fresh) await library.saveSeasons(fresh, r.list);
    }
  }

  $effect(() => {
    void movie.id;
    untrack(() => {
      list = undefined;
      note = '';
      void refresh();
    });
  });

  const episodes = $derived(allEpisodes(movie, list));
  const seen = $derived(seenKeys(library.episodesOf(movie.id)));
  const rows = $derived(seasonRows(episodes, seen, list));
  const watching = $derived(library.status(movie.id) === 'watching');
  const active = $derived(activeViewing(library.viewingsOf(movie.id)));
  const next = $derived(watching ? nextEpisode(episodes, active && progressOf(active)) : undefined);
  const aired = (e: EpisodeInfo) => !e.airdate || e.airdate <= today();
  const name = (e: EpisodeInfo) => e.name ?? `Episode ${e.number}`;

  // The season with the next episode starts open (or the first one not finished).
  let opened = $state<Record<number, boolean>>({});
  let openedFor = '';
  $effect(() => {
    if (!rows.length || openedFor === movie.id) return;
    openedFor = movie.id;
    const first = next?.season ?? (rows.find((r) => r.seen < r.episodes.length) ?? rows[0]).number;
    untrack(() => (opened = { [first]: true }));
  });

  function tell(r: { undo: () => Promise<void>; started: boolean; finished: boolean }, what: string) {
    toasts.show(markedMessage(what, movie.title, r), 'info', undefined, { label: 'Undo', run: () => void r.undo() });
  }

  async function toggle(e: EpisodeInfo, box: HTMLInputElement) {
    const ep = epOfInfo(e);
    const on = box.checked;
    if (!sync.settled) await sync.fresh();
    if (on) {
      // A box is ticked only for an episode not watched yet; another device may have ticked it meanwhile.
      const r = await library.markEpisodes(movie, [ep], { date: today(), list, skipSeen: true });
      if (r) tell(r, `Marked ${epText(ep)} as watched today`);
      else toasts.show(`Another device had already ticked ${epText(ep)}.`, 'info');
    } else {
      const undo = await library.unmarkEpisode(movie, ep);
      if (undo) toasts.show(`Unticked ${epText(ep)}.`, 'info', undefined, { label: 'Undo', run: () => void undo() });
    }
    box.checked = seen.has(epKey(ep));
  }

  async function watchedNext() {
    if (!next) return;
    const ep = epOfInfo(next);
    if (!sync.settled) {
      await sync.fresh();
      // Another device may have moved on meanwhile: mark only what's still up next.
      if (!next || !sameEp(epOfInfo(next), ep)) return toasts.show(changedElsewhere(movie.title, next), 'info');
    }
    const r = await library.markEpisodes(movie, [ep], { date: today(), list });
    if (r) tell(r, `Marked ${epText(ep)} as watched today`);
  }

  async function checkAgain() {
    checking = true;
    const before = episodes.length;
    await refresh(true);
    checking = false;
    if (!note) {
      const added = episodes.length - before;
      toasts.show(added > 0 ? `${added === 1 ? 'One new episode' : `${added} new episodes`} in the list.` : 'The episode list is up to date.', 'info');
    }
  }

  let marking = $state<{ season?: number } | null>(null);
</script>

{#if rows.length || note || loading}
  <section class="stack tight seasons" aria-labelledby="seasons-h">
    <div class="head">
      <h2 id="seasons-h">Seasons</h2>
      {#if rows.length}
        <button type="button" class="btn ghost" onclick={() => (marking = {})}>
          <Icon name="check" size={18} /> Mark several
        </button>
      {/if}
    </div>

    {#if next}
      <div class="next">
        <p class="flat">
          <span class="small muted">Up next</span><br />
          <strong>Season {next.season}, episode {next.number}</strong>{#if next.name}<span class="muted">{` · ${next.name}`}</span>{/if}
          {#if !aired(next)}<br /><span class="small muted">Airs {formatDate(next.airdate)}</span>{/if}
        </p>
        {#if aired(next)}
          <button type="button" class="btn primary" onclick={watchedNext}>
            <Icon name="checkCircle" size={18} /> Watched it today
          </button>
        {/if}
      </div>
    {:else if watching && episodes.length}
      <p class="flat small muted">You’ve watched up to the last episode listed.</p>
    {/if}

    {#if loading && !rows.length}
      <p class="flat small muted" role="status">Getting the episode list from TVmaze…</p>
    {/if}

    {#each rows as r (r.number)}
      {@const done = r.seen === r.episodes.length}
      <details class="season" bind:open={opened[r.number]}>
        <summary>
          <span class="sname">Season {r.number}{#if r.year}<span class="small muted">{` · ${r.year}`}</span>{/if}</span>
          <span class="count" class:done>
            {#if done}<Icon name="checkCircle" size={16} />{/if}
            {r.seen} of {r.episodes.length}<span class="visually-hidden">{' watched'}</span>
          </span>
          <span class="bar" aria-hidden="true"><span style="width: {(r.seen / r.episodes.length) * 100}%"></span></span>
          <span class="chev" aria-hidden="true"><Icon name="chevron" size={16} /></span>
        </summary>
        <ul class="episodes">
          {#each r.episodes as e (e.number)}
            <li>
              <label class="ep">
                <input type="checkbox" checked={seen.has(epKey(epOfInfo(e)))} onchange={(ev) => toggle(e, ev.currentTarget)} />
                <span class="num"><span class="visually-hidden">{'Episode '}</span>{e.number}</span>{' '}
                <span class="title">{name(e)}</span>{' '}
                {#if e.airdate}
                  <span class="small muted when">{aired(e) ? '' : 'Airs '}{formatDate(e.airdate)}</span>
                {/if}
              </label>
            </li>
          {/each}
        </ul>
        {#if !done}
          <button type="button" class="btn ghost" onclick={() => (marking = { season: r.number })}>
            Mark season {r.number} as watched
          </button>
        {/if}
      </details>
    {/each}

    {#if note}
      <p class="flat small muted" role="status">{note}</p>
    {/if}
    {#if list}
      <p class="flat small muted credit">
        Episodes from <a href={tvmazeUrl(list.tvmazeId)} target="_blank" rel="noopener noreferrer">TVmaze</a> (CC BY-SA).
        <button type="button" class="linkish" onclick={checkAgain} disabled={checking}>
          {checking ? 'Checking…' : 'Check for new episodes'}
        </button>
      </p>
    {/if}
  </section>

  <MarkEpisodes
    open={!!marking}
    show={movie}
    {list}
    {episodes}
    {seen}
    season={marking?.season}
    {next}
    onclose={() => (marking = null)}
  />
{/if}

<style>
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .next {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem 1rem;
    padding: 0.75rem 1rem;
    border: 1px solid var(--border);
    border-radius: 12px;
    background: var(--surface);
  }

  .season {
    border-top: 1px solid var(--border);
  }

  .season:last-of-type {
    border-bottom: 1px solid var(--border);
  }

  .season summary {
    gap: 0.75rem;
    color: var(--text);
    list-style: none;
  }

  .season summary::-webkit-details-marker {
    display: none;
  }

  .sname {
    font-weight: 600;
  }

  .count {
    margin-left: auto;
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    color: var(--text-2);
    font-variant-numeric: tabular-nums;
  }

  .count.done {
    color: var(--ok);
  }

  .bar {
    flex: none;
    width: 4rem;
    height: 6px;
    border-radius: 3px;
    background: var(--surface-2);
    overflow: hidden;
  }

  .bar span {
    display: block;
    height: 100%;
    background: var(--accent);
  }

  .chev {
    display: flex;
    color: var(--text-2);
    transition: transform 0.15s;
  }

  .season[open] .chev {
    transform: rotate(180deg);
  }

  .episodes {
    list-style: none;
    margin: 0;
    padding: 0 0 0.4rem;
  }

  .ep {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    min-height: 44px;
    cursor: pointer;
  }

  .ep input {
    flex: none;
    width: 1.25rem;
    height: 1.25rem;
    margin: 0;
    accent-color: var(--accent);
  }

  .num {
    flex: none;
    min-width: 1.6em;
    text-align: right;
    color: var(--text-2);
    font-variant-numeric: tabular-nums;
  }

  .title {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .when {
    flex: none;
    text-align: right;
  }

  .season > .btn {
    margin: 0 0 0.6rem;
  }

  .linkish {
    background: none;
    border: 0;
    padding: 0;
    min-height: 44px;
    font: inherit;
    color: var(--accent);
    text-decoration: underline;
    cursor: pointer;
  }

  @media (prefers-reduced-motion: reduce) {
    .chev {
      transition: none;
    }
  }
</style>
