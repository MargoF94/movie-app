<script lang="ts">
  import { tick } from 'svelte';
  import { STATUSES, STATUS_ICON, STATUS_LABEL } from '../lib/constants';
  import { isShow, progressWords } from '../lib/shows';
  import { library } from '../lib/store.svelte';
  import { toasts } from '../lib/toast.svelte';
  import type { Movie, Status } from '../lib/types';
  import { formatDate, today } from '../lib/util';
  import { activeViewing, type StatusDetails } from '../lib/viewings';
  import Icon from './Icon.svelte';
  import ViewingDialog from './ViewingDialog.svelte';

  // A movie's status, and a menu to change it (as in Reading Log). Watched and Didn't finish ask
  // which day first; every change can be undone from the message that follows.
  let { movie }: { movie: Movie } = $props();

  let open = $state(false);
  let asking = $state<null | 'watched' | 'stopped'>(null);
  let toggle: HTMLButtonElement | undefined = $state();
  let menu: HTMLDivElement | undefined = $state();

  const status = $derived(library.status(movie.id));
  const watching = $derived(status === 'watching');
  const active = $derived(activeViewing(library.viewingsOf(movie.id)));

  async function openMenu() {
    open = !open;
    if (!open) return;
    await tick();
    menu?.querySelector<HTMLButtonElement>('[aria-checked="true"], button')?.focus();
  }

  function close(refocus = true) {
    open = false;
    if (refocus) toggle?.focus();
  }

  function pick(target: Status | 'again') {
    close();
    if (target !== 'again' && target === status) return;
    if (target === 'watched' || target === 'again') asking = 'watched';
    else if (target === 'stopped') asking = 'stopped';
    else void apply(target, { date: today() });
  }

  function message(target: Status, d: StatusDetails, before: Status): string {
    const day = !d.date ? '' : d.date === today() ? ' today' : ` on ${formatDate(d.date)}`;
    switch (target) {
      case 'want':
        return before === 'watched' ? 'On your watchlist, to watch again.' : 'Added to your watchlist.';
      case 'watching':
        return before === 'watched' ? 'Marked as currently watching, again.' : 'Marked as currently watching.';
      case 'watched':
        return `Marked as watched${day}.`;
      case 'stopped': {
        const far = progressWords(d, isShow(movie));
        return `Marked as didn’t finish${far ? `, at ${far}` : ''}.`;
      }
      case 'none':
        return before === 'want' ? 'Taken off your watchlist.' : 'No longer marked as watching.';
    }
  }

  async function apply(target: Status, d: StatusDetails) {
    const before = status;
    const done = await library.setStatus(movie, target, d);
    if (!done) return;
    toasts.show(message(target, d, before), 'info', undefined, { label: 'Undo', run: () => void done.undo() });
  }

  function onkeydown(e: KeyboardEvent) {
    if (!open) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = [...(menu?.querySelectorAll<HTMLButtonElement>('button:not([disabled])') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
  }
</script>

<div
  class="status-menu"
  role="presentation"
  {onkeydown}
  onfocusout={(e) => {
    if (open && !e.currentTarget.contains(e.relatedTarget as Node)) close(false);
  }}
>
  <button
    type="button"
    class="btn toggle status-{status}"
    aria-haspopup="menu"
    aria-expanded={open}
    bind:this={toggle}
    onclick={openMenu}
  >
    <Icon name={STATUS_ICON[status]} size={18} />
    <span><span class="visually-hidden">Status: </span>{status === 'none' ? 'Set status' : STATUS_LABEL[status]}</span>
    <Icon name="chevron" size={16} />
  </button>
  {#if open}
    <div class="menu" role="menu" aria-label="Status" bind:this={menu}>
      {#each STATUSES as s (s.value)}
        <button type="button" role="menuitemradio" aria-checked={s.value === status} onclick={() => pick(s.value)}>
          <Icon name={s.icon} size={18} />
          <span class="text">
            <span class="name">{s.label}</span>
            <span class="hint">{s.hint}</span>
          </span>
          {#if s.value === status}<Icon name="check" size={16} />{/if}
        </button>
      {/each}
      {#if status === 'watched' || status === 'want' || status === 'watching'}
        <hr />
      {/if}
      {#if status === 'watched'}
        <button type="button" role="menuitem" onclick={() => pick('again')}>
          <Icon name="repeat" size={18} /><span class="name">Watched it again…</span>
        </button>
      {/if}
      {#if status === 'want'}
        <button type="button" role="menuitem" onclick={() => pick('none')}>
          <Icon name="close" size={18} /><span class="name">Take off watchlist</span>
        </button>
      {:else if status === 'watching'}
        <button type="button" role="menuitem" onclick={() => pick('none')}>
          <Icon name="close" size={18} /><span class="name">Not watching it after all</span>
        </button>
      {/if}
    </div>
  {/if}
</div>

<ViewingDialog
  open={asking !== null}
  mode={asking ?? 'watched'}
  finishing={watching}
  viewing={watching ? active : undefined}
  runtime={movie.runtimeMinutes}
  show={isShow(movie) ? movie : undefined}
  movieTitle={movie.title}
  onclose={() => (asking = null)}
  onsave={(f) => {
    const target = asking ?? 'watched';
    asking = null;
    void apply(target, { date: f.date, minutes: f.minutes, season: f.season, episode: f.episode, fields: f.details });
  }}
/>

<style>
  .status-menu {
    position: relative;
    display: inline-block;
  }

  .toggle {
    gap: 0.5em;
  }

  .status-want,
  .status-watching {
    background: var(--accent-soft);
    border-color: var(--accent);
    color: var(--text);
  }

  .status-watched :global(svg:first-child) {
    color: var(--ok);
  }

  .menu {
    position: absolute;
    z-index: 40;
    top: calc(100% + 4px);
    left: 0;
    width: max-content;
    max-width: min(20rem, calc(100vw - 2rem));
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    box-shadow: var(--shadow);
    padding: 4px;
    display: flex;
    flex-direction: column;
  }

  .menu button {
    display: flex;
    align-items: center;
    gap: 0.65em;
    min-height: 44px;
    text-align: left;
    background: none;
    border: none;
    color: inherit;
    font: inherit;
    padding: 0.45em 0.75em;
    border-radius: 4px;
    cursor: pointer;
  }

  .menu button:hover,
  .menu button:focus-visible {
    background: var(--surface-2);
  }

  .menu button[aria-checked='true'] {
    color: var(--accent);
    font-weight: 600;
  }

  .text {
    display: flex;
    flex-direction: column;
    flex: 1;
  }

  .hint {
    font-size: 0.8rem;
    color: var(--text-2);
    font-weight: 400;
  }

  hr {
    border: none;
    border-top: 1px solid var(--border);
    margin: 4px 0;
  }
</style>
