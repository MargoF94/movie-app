<script lang="ts">
  // A number with what it counts, as in Reading Log's StatTile. `big` is the one number a page
  // leads with. Inside a <dl>: the label is the term, the number and its note describe it.
  let { label, value, sub = '', big = false }: { label: string; value: string; sub?: string; big?: boolean } = $props();
</script>

<div class="tile" class:big>
  <dt>{label}</dt>
  <dd class="value">{value}</dd>
  {#if sub}<dd class="sub">{sub}</dd>{/if}
</div>

<style>
  .tile {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 0.75rem 0.9rem;
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    min-width: 0;
  }

  dt {
    font-size: 0.82rem;
    color: var(--text-2);
    font-weight: 500;
  }

  dd {
    margin: 0;
  }

  .value {
    font-size: 1.6rem;
    font-weight: 600;
    line-height: 1.2;
  }

  .big .value {
    font-size: 3rem;
    line-height: 1.1;
  }

  .sub {
    font-size: 0.8rem;
    color: var(--text-2);
    overflow-wrap: anywhere;
  }
</style>
