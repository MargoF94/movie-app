<script lang="ts">
  import type { Count } from '../../lib/stats';
  import { formatNumber } from '../../lib/util';

  // A top list: one bar a row, most first, in one colour, as Reading Log's BarList. Every number is
  // printed at its bar's end, so nothing needs hovering. Each row is a link (a person's page, or
  // those movies in the Library), tall enough to tap.
  let {
    title,
    rows,
    one = 'movie',
    many = `${one}s`,
  }: {
    title: string;
    rows: Count[];
    /** What the numbers count, for screen readers: "movie", "time". */
    one?: string;
    many?: string;
  } = $props();

  const max = $derived(Math.max(1, ...rows.map((r) => r.count)));
</script>

<section class="card bars">
  <h3>{title}</h3>
  <ol>
    {#each rows as r (r.key)}
      <li>
        <a href={r.href}>
          <span class="name">{r.label}</span>
          <span class="track">
            <span class="bar" style:width="calc((100% - 2.6rem) * {r.count / max})"></span>
            <span class="value">{formatNumber(r.count)}<span class="visually-hidden">&nbsp;{r.count === 1 ? one : many}</span></span>
          </span>
        </a>
      </li>
    {/each}
  </ol>
</section>

<style>
  .bars {
    min-width: 0;
    padding-bottom: 0.6rem;
  }

  h3 {
    margin: 0 0 0.3rem;
    font-size: 1rem;
  }

  ol {
    list-style: none;
    margin: 0 -0.5rem;
    padding: 0;
  }

  a {
    display: grid;
    grid-template-columns: minmax(0, 9.5rem) minmax(0, 1fr);
    align-items: center;
    gap: 0.6rem;
    min-height: 44px;
    padding: 0.2rem 0.5rem;
    border-radius: var(--radius-sm);
    color: var(--text);
    text-decoration: none;
    font-size: 0.9rem;
    -webkit-tap-highlight-color: transparent;
  }

  a:hover {
    background: var(--surface-2);
  }

  a:hover .name {
    text-decoration: underline;
  }

  .name {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    overflow-wrap: anywhere;
    line-height: 1.25;
  }

  .track {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    min-width: 0;
  }

  .bar {
    height: 12px;
    min-width: 2px;
    border-radius: 0 4px 4px 0;
    flex: 0 0 auto;
    background: var(--series-1);
  }

  .value {
    color: var(--text-2);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    font-size: 0.85rem;
  }

  @media (forced-colors: active) {
    .bar {
      background: CanvasText;
      forced-color-adjust: none;
    }
  }
</style>
