<script lang="ts" module>
  export interface ColumnSeries {
    name: string;
    /** A CSS colour, such as var(--series-1). */
    color: string;
    values: number[];
  }

  /** 0, step, 2·step… covering max, at round whole numbers (the charts count movies). */
  export function niceTicks(max: number): number[] {
    if (max <= 0) return [0, 1];
    const raw = max / 4;
    const mag = Math.max(1, 10 ** Math.floor(Math.log10(raw)));
    const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
    const ticks: number[] = [];
    for (let v = 0; v < max + step; v += step) ticks.push(v);
    return ticks;
  }

  let measurer: CanvasRenderingContext2D | null | undefined;
  /** The widest of some labels, in the 11px type they're drawn in. */
  function widest(list: string[]): number {
    measurer ??= typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
    if (measurer) measurer.font = `11px ${getComputedStyle(document.body).fontFamily}`;
    return Math.max(0, ...list.map((l) => (measurer ? measurer.measureText(l).width : l.length * 7)));
  }
</script>

<script lang="ts">
  import { formatNumber } from '../../lib/util';

  // Thin columns, stacked when there are two series, as Reading Log's ColumnChart. Pointing, a tap,
  // or the arrow keys show every series at a column. Keyboards and screen readers move through the
  // columns with a hidden slider (as the stars do), which says each column's numbers; the table
  // under the chart has them all.
  let {
    title,
    heading = 'h2',
    labels,
    tiny = undefined,
    long = labels,
    series,
    caption = '',
    empty = 'Nothing in this period.',
    first = '',
    height = 180,
  }: {
    title: string;
    heading?: 'h2' | 'h3';
    /** Under the columns: short. */
    labels: string[];
    /** Shorter still ("J", "F"…), used when the labels don't all fit side by side but these do. */
    tiny?: string[];
    /** In the tooltip and the table: in full. */
    long?: string[];
    series: ColumnSeries[];
    caption?: string;
    /** Said instead of the chart when every column is empty. */
    empty?: string;
    /** The table's first column heading, such as Month. */
    first?: string;
    height?: number;
  } = $props();

  let width = $state(320);
  let hovered = $state<number | null>(null);
  let tableOpen = $state(false);
  let root: HTMLElement | undefined = $state();
  let pointer = 'mouse';

  const M = { top: 18, right: 4, bottom: 22, left: 30 };
  const n = $derived(labels.length);
  const totals = $derived(labels.map((_, i) => series.reduce((s, x) => s + (x.values[i] ?? 0), 0)));
  const ticks = $derived(niceTicks(Math.max(0, ...totals)));
  const yMax = $derived(ticks.at(-1) || 1);
  const plotW = $derived(Math.max(10, width - M.left - M.right));
  const plotH = $derived(height - M.top - M.bottom);
  const band = $derived(plotW / Math.max(1, n));
  const barW = $derived(Math.max(3, Math.min(24, band * 0.62)));
  const y = (v: number) => M.top + plotH - (v / yMax) * plotH;
  const isEmpty = $derived(totals.every((t) => t === 0));
  const peak = $derived(totals.indexOf(Math.max(...totals)));
  // Every column labelled when the labels fit side by side (or the tiny ones do); else as many as fit.
  const GAP = 6;
  const shown = $derived(tiny && widest(labels) + GAP > band && widest(tiny) + GAP <= band ? tiny : labels);
  const labelEvery = $derived(Math.max(1, Math.ceil((widest(shown) + GAP) / band)));

  /** A column with a 4px rounded top (the data end), square at the baseline. */
  function column(x: number, top: number, h: number, rounded: boolean): string {
    const r = rounded ? Math.min(4, h, barW / 2) : 0;
    const b = top + h;
    return `M${x},${b}V${top + r}Q${x},${top} ${x + r},${top}H${x + barW - r}Q${x + barW},${top} ${x + barW},${top + r}V${b}Z`;
  }

  // Segments from the bottom up, with a 2px gap of the card's colour between them.
  const stacks = $derived(
    labels.map((_, i) => {
      const x = M.left + band * i + (band - barW) / 2;
      let base = M.top + plotH;
      const segs: { d: string; k: number; color: string }[] = [];
      const present = series.map((s, k) => ({ s, k, v: s.values[i] ?? 0 })).filter((p) => p.v > 0);
      present.forEach((p, j) => {
        const h = (p.v / yMax) * plotH;
        const gap = j > 0 ? 2 : 0;
        const segH = Math.max(0, h - gap);
        const top = base - gap - segH;
        segs.push({ d: column(x, top, segH, j === present.length - 1), k: p.k, color: p.s.color });
        base = top;
      });
      return { x, segs, top: base };
    }),
  );

  const fmt = (v: number) => formatNumber(Math.round(v));
  /** "January 2026: 1 new, 2 rewatch", read out by the slider. */
  const valueText = (i: number) => `${long[i]}: ${series.map((s) => `${fmt(s.values[i] ?? 0)} ${s.name.toLowerCase()}`).join(', ')}`;

  /** A tap shows a column's numbers, and hides them on a second tap (a mouse only needs to point). */
  function tap(i: number) {
    if (pointer !== 'mouse') hovered = hovered === i ? null : i;
  }
</script>

<svelte:window
  onpointerdown={(e) => {
    if (hovered !== null && root && !root.contains(e.target as Node)) hovered = null;
  }}
/>

<figure class="chart" bind:this={root}>
  <figcaption>
    <svelte:element this={heading} class="title">{title}</svelte:element>
    {#if caption}<p class="small muted">{caption}</p>{/if}
  </figcaption>

  {#if isEmpty}
    <p class="none small muted">{empty}</p>
  {:else}
    {#if series.length > 1}
      <div class="legend" aria-hidden="true">
        {#each series as s, k (s.name)}<span><i class="k{k}" style:background={s.color}></i>{s.name}</span>{/each}
      </div>
    {/if}
    <div class="plot" bind:clientWidth={width}>
      <input
        type="range"
        class="visually-hidden"
        min="0"
        max={n - 1}
        step="1"
        value={hovered ?? peak}
        aria-label={title}
        aria-valuetext={valueText(hovered ?? peak)}
        oninput={(e) => (hovered = +e.currentTarget.value)}
        onfocus={() => (hovered ??= peak)}
        onblur={() => (hovered = null)}
      />
      <svg
        {width}
        {height}
        role="presentation"
        aria-hidden="true"
        onpointerdown={(e) => (pointer = e.pointerType)}
        onpointerleave={(e) => {
          if (e.pointerType === 'mouse') hovered = null;
        }}
      >
        {#each ticks as t (t)}
          <line class="grid" x1={M.left} x2={M.left + plotW} y1={y(t)} y2={y(t)} />
          <text class="tick" x={M.left - 6} y={y(t)} dy="0.32em" text-anchor="end">{fmt(t)}</text>
        {/each}
        <line class="axis" x1={M.left} x2={M.left + plotW} y1={M.top + plotH} y2={M.top + plotH} />
        {#each stacks as st, i (i)}
          <g class:dim={hovered !== null && hovered !== i}>
            {#each st.segs as seg, j (j)}<path class="k{seg.k}" d={seg.d} fill={seg.color} />{/each}
          </g>
          {#if i % labelEvery === 0}
            <text class="tick" x={M.left + band * i + band / 2} y={height - 6} text-anchor="middle">{shown[i]}</text>
          {/if}
          {#if i === peak && hovered === null}
            <text class="peak" x={st.x + barW / 2} y={st.top - 5} text-anchor="middle">{fmt(totals[i])}</text>
          {/if}
          <rect
            class="hit"
            role="presentation"
            x={M.left + band * i}
            y={M.top}
            width={band}
            height={plotH}
            onpointerenter={(e) => {
              if (e.pointerType === 'mouse') hovered = i;
            }}
            onclick={() => tap(i)}
          />
        {/each}
      </svg>
      {#if hovered !== null}
        {@const left = Math.min(Math.max(M.left + band * hovered + band / 2, 72), width - 72)}
        <div class="tip" style:left="{left}px" aria-hidden="true">
          <div class="tip-title">{long[hovered]}</div>
          {#each series as s, k (s.name)}
            <div class="tip-row"><i class="k{k}" style:background={s.color}></i><strong>{fmt(s.values[hovered] ?? 0)}</strong><span>{s.name}</span></div>
          {/each}
        </div>
      {/if}
    </div>
    <details class="table-view" bind:open={tableOpen}>
      <summary>{tableOpen ? 'Hide table' : 'Show table'}</summary>
      <div class="table-wrap">
        <table>
          <caption class="visually-hidden">{title}</caption>
          <thead>
            <tr>
              <th scope="col">{first}</th>
              {#each series as s (s.name)}<th scope="col">{s.name}</th>{/each}
              {#if series.length > 1}<th scope="col">Total</th>{/if}
            </tr>
          </thead>
          <tbody>
            {#each long as l, i (i)}
              <tr>
                <th scope="row">{l}</th>
                {#each series as s (s.name)}<td>{fmt(s.values[i] ?? 0)}</td>{/each}
                {#if series.length > 1}<td>{fmt(totals[i])}</td>{/if}
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    </details>
  {/if}
</figure>

<style>
  .chart {
    margin: 0;
    min-width: 0;
  }

  figcaption .title {
    margin: 0;
    font-size: 1rem;
  }

  figcaption p {
    margin: 0.15rem 0 0;
  }

  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem 1rem;
    margin: 0.55rem 0 0.1rem;
    font-size: 0.82rem;
    color: var(--text-2);
  }

  .legend span {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
  }

  .legend i {
    width: 10px;
    height: 10px;
    border-radius: 2px;
    display: inline-block;
  }

  .plot {
    position: relative;
    margin-top: 0.4rem;
  }

  svg {
    display: block;
    overflow: visible;
    border-radius: var(--radius-sm);
    -webkit-tap-highlight-color: transparent;
  }

  /* The hidden slider has the focus: show it around the chart. */
  .plot:has(input:focus-visible) svg {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .grid {
    stroke: var(--chart-grid);
    stroke-width: 1;
  }

  .axis {
    stroke: var(--chart-axis);
    stroke-width: 1;
  }

  .tick {
    fill: var(--text-2);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
  }

  .peak {
    fill: var(--text-2);
    font-size: 11px;
    font-weight: 600;
  }

  g {
    transition: opacity 0.12s;
  }

  g.dim {
    opacity: 0.4;
  }

  .hit {
    fill: transparent;
  }

  /* On touch screens, a pointer cursor makes Safari send taps on the columns to the chart. */
  @media (hover: none) {
    .hit {
      cursor: pointer;
    }
  }

  .tip {
    position: absolute;
    top: -0.4rem;
    translate: -50% 0;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    box-shadow: var(--shadow);
    padding: 0.4rem 0.6rem;
    font-size: 0.82rem;
    pointer-events: none;
    white-space: nowrap;
    z-index: 5;
  }

  .tip-title {
    color: var(--text-2);
    margin-bottom: 0.15rem;
  }

  .tip-row {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }

  .tip-row i {
    width: 12px;
    height: 2px;
    border-radius: 1px;
    display: inline-block;
  }

  .tip-row span {
    color: var(--text-2);
  }

  .none {
    padding: 1.2rem 0 0.4rem;
    margin: 0;
  }

  .table-view summary {
    display: flex;
    align-items: center;
    width: fit-content;
    min-height: 44px;
    min-width: 44px;
    cursor: pointer;
    color: var(--accent);
    font-size: 0.9rem;
    font-weight: 500;
  }

  .table-wrap {
    overflow-x: auto;
  }

  table {
    border-collapse: collapse;
    font-size: 0.85rem;
    margin: 0.1rem 0 0.3rem;
  }

  th,
  td {
    padding: 0.25rem 1rem 0.25rem 0;
    text-align: right;
    font-variant-numeric: tabular-nums;
    border-bottom: 1px solid var(--border);
  }

  thead th {
    color: var(--text-2);
    font-weight: 500;
  }

  th:first-child {
    text-align: left;
    font-weight: 500;
    white-space: nowrap;
  }

  @media (forced-colors: active) {
    .k0 {
      fill: CanvasText;
      background: CanvasText !important;
      forced-color-adjust: none;
    }

    .k1 {
      fill: GrayText;
      background: GrayText !important;
      forced-color-adjust: none;
    }
  }
</style>
