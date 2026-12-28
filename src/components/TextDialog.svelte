<script lang="ts">
  import { untrack } from 'svelte';
  import { renderMarkdown } from '../lib/markdown';
  import Modal from './Modal.svelte';

  // Writing a review or notes: Markdown, with Write / Preview, ||spoilers|| and, for reviews,
  // "Has spoilers" to hide the whole text until tapped.
  let {
    open,
    title,
    label,
    value = '',
    spoiler = undefined,
    onsave,
    onclose,
  }: {
    open: boolean;
    title: string;
    label: string;
    value?: string;
    /** Given (true or false): offers "Has spoilers". */
    spoiler?: boolean;
    onsave: (text: string, spoiler: boolean) => void;
    onclose: () => void;
  } = $props();

  const uid = $props.id();
  const formId = `${uid}-form`;
  let text = $state('');
  let hidden = $state(false);
  let preview = $state(false);

  $effect(() => {
    if (open)
      untrack(() => {
        text = value;
        hidden = !!spoiler;
        preview = false;
      });
  });

  function save(e: Event) {
    e.preventDefault();
    onsave(text.trim(), hidden);
  }
</script>

<Modal {open} {title} {onclose}>
  <form id={formId} class="stack" onsubmit={save}>
    <div class="tabs" role="group" aria-label="Show">
      <button type="button" aria-pressed={!preview} onclick={() => (preview = false)}>Write</button>
      <button type="button" aria-pressed={preview} onclick={() => (preview = true)}>Preview</button>
    </div>
    {#if preview}
      <div class="prose preview" aria-live="polite">
        {#if text.trim()}
          <!-- eslint-disable-next-line svelte/no-at-html-tags -- cleaned by DOMPurify -->
          {@html renderMarkdown(text)}
        {:else}
          <p class="muted">Nothing written yet.</p>
        {/if}
      </div>
    {:else}
      <div class="field">
        <label class="label" for="{uid}-text">{label}</label>
        <textarea id="{uid}-text" bind:value={text} rows="10" maxlength="50000" aria-describedby="{uid}-hint"></textarea>
        <span class="small muted" id="{uid}-hint">
          Markdown works: *italics*, **bold**, lists. Put a spoiler between two bars on each side, ||like this||, to
          hide it until tapped.
        </span>
      </div>
    {/if}
    {#if spoiler !== undefined}
      <label class="check">
        <input type="checkbox" bind:checked={hidden} />
        <span>Has spoilers: hide the whole review until tapped</span>
      </label>
    {/if}
  </form>
  {#snippet footer()}
    <button type="button" class="btn ghost" onclick={onclose}>Cancel</button>
    <button type="submit" form={formId} class="btn primary">Save</button>
  {/snippet}
</Modal>

<style>
  .tabs {
    display: inline-flex;
    align-self: flex-start;
    background: var(--surface-2);
    border-radius: var(--radius-sm);
    padding: 3px;
    gap: 3px;
  }

  .tabs button {
    min-height: 44px;
    min-width: 44px;
    padding: 0 1rem;
    border: none;
    border-radius: 4px;
    background: none;
    color: var(--text-2);
    font: inherit;
    font-weight: 500;
    cursor: pointer;
  }

  .tabs button[aria-pressed='true'] {
    background: var(--surface);
    color: var(--text);
    box-shadow: var(--shadow);
  }

  textarea {
    resize: vertical;
  }

  .preview {
    min-height: 8rem;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    padding: 0.6rem 0.9rem;
  }
</style>
