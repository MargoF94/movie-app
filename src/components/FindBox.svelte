<script lang="ts">
  import { onDestroy } from 'svelte';
  import { router } from '../lib/router.svelte';

  // A box to find something in a long list (people, series, genres…). What's typed is put in the
  // address (?find=…) once typing pauses, so Back from a page opened from the results shows them
  // again. Not on every key: Safari refuses a page that changes its address too often.
  let { label, value = $bindable('') }: { label: string; value?: string } = $props();

  let timer: ReturnType<typeof setTimeout> | undefined;

  function typed(text: string) {
    value = text;
    clearTimeout(timer);
    timer = setTimeout(() => router.setQuery({ find: text.trim() ? text : undefined }), 500);
  }

  onDestroy(() => clearTimeout(timer));
</script>

<input type="search" {value} oninput={(e) => typed(e.currentTarget.value)} placeholder="{label}…" aria-label={label} autocomplete="off" enterkeyhint="search" />

<style>
  input {
    flex: 1;
    min-width: 0;
  }
</style>
