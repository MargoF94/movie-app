<script module lang="ts">
  const NEW = '__new__';
</script>

<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { joinPeople, sameName, splitPeople } from '../lib/viewings';
  import Icon from './Icon.svelte';

  // Who with: pick people watched with before from a dropdown, as many as came, or "Someone
  // new…" to type a name (offered next time). Kept as one line of text: "Sam, Lou".
  // A name typed but not added yet counts too, so Save keeps it; leaving the box changes nothing
  // on screen (removing it then would move the button being tapped).
  let { label, value = $bindable(''), known = [] }: { label: string; value?: string; known?: string[] } = $props();

  const uid = $props.id();
  // The sheet builds its fields afresh each time it opens, so this reads the saved names once.
  let names = $state(untrack(() => splitPeople(value)));
  let draft = $state('');
  let adding = $state(false);
  let input: HTMLInputElement | undefined = $state();
  let picker: HTMLSelectElement | undefined = $state();

  const options = $derived(known.filter((k) => !names.some((n) => sameName(n, k))));
  const typingOnly = $derived(!known.length && !names.length);

  function update() {
    value = joinPeople([...names, ...splitPeople(draft)]) ?? '';
  }

  function add(list: string[]) {
    for (const name of list) if (!names.some((n) => sameName(n, name))) names.push(name);
    update();
  }

  async function pick(v: string) {
    if (picker) picker.value = '';
    if (v === NEW) {
      adding = true;
      await tick();
      input?.focus();
    } else if (v) add([v]);
  }

  /** The typed names become chips; the dropdown comes back, ready for someone else. */
  async function commit() {
    const typed = splitPeople(draft);
    draft = '';
    if (!typed.length) {
      update();
      return;
    }
    add(typed);
    adding = false;
    await tick();
    (picker ?? input)?.focus();
  }

  function remove(name: string) {
    names = names.filter((n) => n !== name);
    update();
  }
</script>

<div class="field" role="group" aria-labelledby="{uid}-label">
  <span class="label" id="{uid}-label">{label}</span>
  {#if names.length}
    <ul class="people">
      {#each names as name (name)}
        <li>
          <span>{name}</span>
          <button type="button" class="btn ghost icon" aria-label="Remove {name}" onclick={() => remove(name)}>
            <Icon name="close" size={16} />
          </button>
        </li>
      {/each}
    </ul>
  {/if}
  {#if !typingOnly && !adding}
    <select bind:this={picker} aria-label={names.length ? 'Add someone else' : 'Choose who'} onchange={(e) => pick(e.currentTarget.value)}>
      <option value="">{names.length ? 'Add someone else…' : 'Choose…'}</option>
      {#if options.length}
        <optgroup label="Watched with before">
          {#each options as o (o)}<option value={o}>{o}</option>{/each}
        </optgroup>
      {/if}
      <option value={NEW}>Someone new…</option>
    </select>
  {/if}
  {#if typingOnly || adding}
    <div class="row new">
      <input
        bind:this={input}
        bind:value={draft}
        aria-label={names.length ? 'Name of someone else' : 'Name'}
        aria-describedby="{uid}-hint"
        autocomplete="off"
        maxlength="80"
        oninput={update}
        onkeydown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            void commit();
          }
        }}
      />
      <button type="button" class="btn" onclick={() => void commit()}>Add</button>
    </div>
    <span class="small muted" id="{uid}-hint">Separate several names with commas. They’re offered next time.</span>
  {/if}
</div>

<style>
  .people {
    list-style: none;
    margin: 0 0 0.2rem;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }

  .people li {
    display: inline-flex;
    align-items: center;
    gap: 0.1rem;
    padding-left: 0.85rem;
    border: 1px solid var(--accent);
    background: var(--accent-soft);
    border-radius: 999px;
    font-weight: 600;
  }

  .new {
    flex-wrap: nowrap;
    gap: 0.5rem;
  }

  .new input {
    flex: 1;
  }
</style>
