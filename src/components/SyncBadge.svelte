<script lang="ts">
  import { sync } from '../lib/sync.svelte';
  import Icon from './Icon.svelte';

  const label = $derived.by(() => {
    switch (sync.state) {
      case 'off':
        return 'Sync off';
      case 'syncing':
        return 'Syncing…';
      case 'offline':
        return 'Offline';
      case 'error':
        return 'Can’t sync';
      default:
        return sync.pending ? 'Changes waiting' : 'Synced';
    }
  });

  // What a screen reader hears: changes of state, but not every "Syncing…" in between.
  let announced = $state('');
  $effect(() => {
    if (sync.state !== 'syncing') announced = sync.state === 'error' ? `Can’t sync. ${sync.error ?? ''}` : label;
  });

  const icon = $derived(
    sync.state === 'error'
      ? 'alert'
      : sync.state === 'offline' || sync.state === 'off'
        ? 'cloudOff'
        : sync.state === 'syncing' || sync.pending
          ? 'sync'
          : 'check',
  );

  // Hover text: what it means and what to do.
  const hint = $derived.by(() => {
    if (sync.state === 'off') return 'Not syncing. Set it up in Settings → Sync.';
    if (sync.state === 'offline') return 'Offline. Changes are saved on this device and sync when you’re back online.';
    if (sync.state === 'error') return `${sync.error ?? 'Sync stopped.'} Open Settings → Sync for details.`;
    return sync.pending ? 'Changes waiting to sync. Tap to sync now.' : 'Everything is synced. Tap to sync now.';
  });
</script>

<a
  href="#/settings"
  class="sync sync-{sync.state}"
  class:pending={sync.pending}
  title={hint}
  aria-label="{label}. {hint}"
  onclick={() => {
    if (sync.state === 'error' || sync.state === 'idle') void sync.run();
  }}
>
  <span class="ic" class:spin={sync.state === 'syncing'}><Icon name={icon} size={16} /></span>
  <span class="text">{label}</span>
</a>
<span class="visually-hidden" role="status">{announced}</span>

<style>
  .sync {
    display: inline-flex;
    align-items: center;
    gap: 0.4em;
    min-height: 44px;
    font-size: 0.8rem;
    color: var(--text-2);
    text-decoration: none;
    padding: 0 0.7em;
    border-radius: 999px;
  }

  .sync:hover {
    background: var(--surface-2);
  }

  .sync-error {
    color: var(--danger);
    font-weight: 600;
  }

  .sync-idle:not(.pending) {
    color: var(--ok);
  }

  .sync-idle.pending {
    color: var(--warn);
  }

  .ic {
    display: inline-flex;
  }

  .spin {
    animation: spin 1s linear infinite;
  }

  @keyframes spin {
    to {
      rotate: 360deg;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .spin {
      animation: none;
    }
  }
</style>
