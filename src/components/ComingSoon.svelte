<script lang="ts">
  import Icon from './Icon.svelte';

  // A screen that arrives in a later build step.
  let { title, icon, text }: { title: string; icon: string; text: string } = $props();
</script>

<h1>{title}</h1>
<div class="card soon">
  <span class="ic"><Icon name={icon} size={32} /></span>
  <p>{text}</p>
  <p class="small muted">Coming in a later update. The app updates itself; Settings shows which version you have.</p>
</div>

<style>
  .soon {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 0.25rem;
    padding: 2rem 1.25rem;
    max-width: 560px;
  }

  .ic {
    color: var(--accent);
    margin-bottom: 0.5rem;
  }

  p {
    margin: 0;
    max-width: 36ch;
  }
</style>
