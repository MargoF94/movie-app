<script module lang="ts">
  /** The option that opens the text field. */
  const OTHER = '__other__';
</script>

<script lang="ts">
  import { tick } from 'svelte';
  import { sameName } from '../lib/viewings';

  // One choice from a dropdown: the ones used before, then usual ones, then "Other…" to type a
  // new one (offered next time). With nothing to choose from, it's a text field straight away.
  let {
    label,
    value = $bindable(''),
    used = [],
    common = [],
    commonLabel = 'Others',
    otherLabel = 'Other…',
    placeholder = '',
    maxlength = 120,
  }: {
    label: string;
    value?: string;
    used?: string[];
    common?: string[];
    commonLabel?: string;
    otherLabel?: string;
    placeholder?: string;
    maxlength?: number;
  } = $props();

  const uid = $props.id();
  let typing = $state(false);
  let input: HTMLInputElement | undefined = $state();

  const extra = $derived(common.filter((c) => !used.some((u) => sameName(u, c))));
  const listed = $derived([...used, ...extra]);
  const match = $derived(value.trim() ? listed.find((o) => sameName(o, value)) : undefined);
  const choice = $derived(typing ? OTHER : !value.trim() ? '' : (match ?? OTHER));

  async function pick(v: string) {
    if (v === OTHER) {
      typing = true;
      if (match) value = '';
      await tick();
      input?.focus();
    } else {
      typing = false;
      value = v;
    }
  }
</script>

{#if listed.length}
  <div class="field">
    <label class="label" for="{uid}-pick">{label}</label>
    <select id="{uid}-pick" value={choice} onchange={(e) => pick(e.currentTarget.value)}>
      <option value="">Not set</option>
      {#if used.length}
        <optgroup label="Used before">
          {#each used as o (o)}<option value={o}>{o}</option>{/each}
        </optgroup>
      {/if}
      {#if extra.length}
        <optgroup label={commonLabel}>
          {#each extra as o (o)}<option value={o}>{o}</option>{/each}
        </optgroup>
      {/if}
      <option value={OTHER}>{otherLabel}</option>
    </select>
    {#if choice === OTHER}
      <label class="field typed">
        <span class="small">Name</span>
        <input bind:this={input} bind:value autocomplete="off" {maxlength} {placeholder} />
      </label>
    {/if}
  </div>
{:else}
  <label class="field">
    <span>{label}</span>
    <input bind:value autocomplete="off" {maxlength} {placeholder} />
  </label>
{/if}

<style>
  .typed {
    margin-top: 0.4rem;
  }
</style>
