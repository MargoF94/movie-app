<script lang="ts">
  // One goal's bar, as in Reading Log's Meter: "5 of 50", a bar on a track of the same hue, and a
  // note ("3 movies ahead of pace"). Screen readers get a progress bar named by its label, with the
  // value in words ("5 of 50 movies").
  let {
    label,
    done,
    target,
    doneText,
    targetText,
    valueText,
    note = '',
  }: { label: string; done: number; target: number; doneText: string; targetText: string; valueText: string; note?: string } = $props();

  const pct = $derived(target > 0 ? Math.min(100, (Math.max(0, done) / target) * 100) : 0);
  const uid = $props.id();
</script>

<div class="meter">
  <div class="head">
    <span id="{uid}-label">{label}</span>
    <span class="value"><strong>{doneText}</strong> of {targetText}</span>
  </div>
  <div
    class="track"
    role="progressbar"
    aria-labelledby="{uid}-label"
    aria-valuemin="0"
    aria-valuemax={target}
    aria-valuenow={Math.min(Math.max(0, done), target)}
    aria-valuetext={valueText}
  >
    <!-- A start, however small, shows as a dot. -->
    <div class="fill" class:started={done > 0} style:width="{pct}%"></div>
  </div>
  {#if note}<p class="note">{note}</p>{/if}
</div>

<style>
  .meter {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    min-width: 0;
  }

  .head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 0.75rem;
    font-size: 0.9rem;
    color: var(--text-2);
  }

  .value {
    white-space: nowrap;
  }

  .value strong {
    color: var(--text);
    font-size: 1.15rem;
    font-weight: 600;
  }

  .track {
    height: 8px;
    border-radius: 999px;
    background: var(--accent-soft);
    overflow: hidden;
  }

  .fill {
    height: 100%;
    border-radius: 999px;
    background: var(--accent);
    transition: width 0.3s ease;
  }

  .fill.started {
    min-width: 8px;
  }

  .note {
    margin: 0;
    font-size: 0.82rem;
    color: var(--text-2);
  }

  @media (prefers-reduced-motion: reduce) {
    .fill {
      transition: none;
    }
  }
</style>
