<script lang="ts">
  import type { StatusDetails } from '../lib/viewings';
  import { today } from '../lib/util';
  import Icon from './Icon.svelte';
  import ViewingDialog from './ViewingDialog.svelte';

  // The buttons that add a movie with a status: Watched (asks which day), Currently watching
  // (from today) or Want to watch. `check` runs first and can stop it (a form with mistakes).
  let {
    movieTitle,
    runtime = undefined,
    show = undefined,
    disabled = false,
    check = () => true,
    date = undefined,
    onadd,
  }: {
    movieTitle: string;
    runtime?: number;
    /** Set for a TV show: Watched then asks when I finished it. */
    show?: { seasonCount?: number; episodeCount?: number };
    /** The day Watched starts on (a day chosen in the diary); today otherwise. */
    date?: string;
    disabled?: boolean;
    check?: () => boolean;
    onadd: (status: 'want' | 'watching' | 'watched', details: StatusDetails) => void;
  } = $props();

  let asking = $state(false);
  const uid = $props.id();
  const labelId = `${uid}-label`;
</script>

<div class="add-as" role="group" aria-labelledby={labelId}>
  <span class="label" id={labelId}>Add as</span>
  <div class="row">
    <button type="button" class="btn primary" {disabled} onclick={() => check() && (asking = true)}>
      <Icon name="checkCircle" size={18} /> Watched
    </button>
    <button type="button" class="btn" {disabled} onclick={() => check() && onadd('watching', { date: today() })}>
      <Icon name="play" size={18} /> Currently watching
    </button>
    <button type="button" class="btn" {disabled} onclick={() => check() && onadd('want', {})}>
      <Icon name="bookmark" size={18} /> Want to watch
    </button>
  </div>
</div>

<ViewingDialog
  open={asking}
  mode="watched"
  {date}
  {runtime}
  {show}
  {movieTitle}
  onclose={() => (asking = false)}
  onsave={(f) => {
    asking = false;
    onadd('watched', { date: f.date, fields: f.details });
  }}
/>

<style>
  .add-as {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }
</style>
