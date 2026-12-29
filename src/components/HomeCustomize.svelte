<script lang="ts">
  // Choose what Home shows, and in what order, as in Reading Log. Each change is saved (and synced)
  // straight away; sections a newer version of the app added stay as they were (home.ts savedLayout).
  import { tick } from 'svelte';
  import { HOME_SECTIONS, homeLayout, isDefaultHome, moveSection, savedLayout, showSection, type HomeSection, type HomeSectionId } from '../lib/home';
  import { library } from '../lib/store.svelte';
  import { toasts } from '../lib/toast.svelte';
  import Icon from './Icon.svelte';
  import Modal from './Modal.svelte';

  let { open, onclose }: { open: boolean; onclose: () => void } = $props();

  const layout = $derived(homeLayout(library.settings.homeSections));
  const info = (id: HomeSectionId) => HOME_SECTIONS.find((s) => s.id === id)!;
  const uid = $props.id();

  function save(next: HomeSection[]) {
    return library.saveSettings({ homeSections: savedLayout(library.settings.homeSections, next) });
  }

  let list: HTMLOListElement | undefined = $state();

  async function move(id: HomeSectionId, by: -1 | 1) {
    await save(moveSection(layout, id, by));
    await tick();
    // Keep the keyboard on the section that moved (its other arrow once it reaches the end).
    const arrow = (dir: string) => list?.querySelector<HTMLButtonElement>(`button[data-move="${id}:${dir}"]`);
    const same = arrow(by < 0 ? 'up' : 'down');
    (same && !same.disabled ? same : arrow(by < 0 ? 'down' : 'up'))?.focus();
  }

  /** Back to the usual Home. The sheet closes, so its message (with Undo) shows over Home: messages sit under an open sheet. */
  async function reset() {
    const before = library.settings.homeSections;
    await library.saveSettings({ homeSections: undefined });
    onclose();
    toasts.show('Home is back to the usual sections and order.', 'info', undefined, {
      label: 'Undo',
      run: () => void library.saveSettings({ homeSections: before }),
    });
  }
</script>

<Modal {open} title="Customize Home" {onclose}>
  <p class="small muted intro" id="{uid}-intro">
    Choose what Home shows, and in what order. A section only appears when there’s something in it. Your choice is the same on
    all your devices.
  </p>
  <ol class="sections" bind:this={list} aria-describedby="{uid}-intro">
    {#each layout as s, i (s.id)}
      {@const sec = info(s.id)}
      <li class:off={s.hidden}>
        <label class="check">
          <input type="checkbox" checked={!s.hidden} onchange={(e) => void save(showSection(layout, s.id, e.currentTarget.checked))} />
          <span class="txt">
            <strong>{sec.label}</strong>
            <span class="small muted">{sec.about}</span>
          </span>
        </label>
        <span class="moves">
          <button
            type="button"
            class="btn ghost icon"
            aria-label="Move {sec.label} up"
            data-move="{s.id}:up"
            disabled={i === 0}
            onclick={() => move(s.id, -1)}
          >
            <Icon name="up" size={20} />
          </button>
          <button
            type="button"
            class="btn ghost icon"
            aria-label="Move {sec.label} down"
            data-move="{s.id}:down"
            disabled={i === layout.length - 1}
            onclick={() => move(s.id, 1)}
          >
            <Icon name="chevron" size={20} />
          </button>
        </span>
      </li>
    {/each}
  </ol>
  {#snippet footer()}
    <button type="button" class="btn ghost reset" disabled={isDefaultHome(layout)} onclick={reset}>Reset to usual</button>
    <button type="button" class="btn primary" onclick={onclose}>Done</button>
  {/snippet}
</Modal>

<style>
  .intro {
    margin: 0 0 0.6rem;
  }

  .sections {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  li {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.35rem 0;
    border-bottom: 1px solid var(--border);
  }

  .check {
    flex: 1;
    min-width: 0;
    min-height: 44px;
    display: flex;
    align-items: center;
    gap: 0.75rem;
    cursor: pointer;
  }

  .check input {
    width: 1.25rem;
    height: 1.25rem;
    flex-shrink: 0;
    accent-color: var(--accent);
  }

  .txt {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .off .txt strong {
    color: var(--text-2);
    font-weight: 500;
  }

  .moves {
    display: flex;
    flex-shrink: 0;
  }

  .moves .btn:disabled {
    opacity: 0.3;
  }

  .reset {
    margin-right: auto;
  }
</style>
