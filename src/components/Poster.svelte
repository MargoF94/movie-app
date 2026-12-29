<script lang="ts">
  import { placeholderColour, titleScale } from '../lib/placeholder';
  import { isRepoPicture, posterSrc } from '../lib/posters';

  // A movie's poster at 2:3: Wikipedia's picture, one I added, or a drawn one with the title and
  // year. `preview` shows a picture that isn't saved yet (picked in the form). `width` is in
  // pixels or any CSS length. The picture is decorative: the title is always written next to it.
  // A TV show's poster has a small "TV" in its corner (screens say "TV show" in words too).
  import type { MovieKind } from '../lib/types';
  let {
    movie,
    width = 120,
    preview = undefined,
    eager = false,
  }: {
    movie: { title: string; year?: number; posterUrl?: string; kind?: MovieKind };
    width?: number | string;
    preview?: string;
    eager?: boolean;
  } = $props();

  let src = $state<string | null>(null);
  let failed = $state(false);
  const url = $derived(preview ?? movie.posterUrl);

  $effect(() => {
    const u = url;
    failed = false;
    src = null;
    if (!u) return;
    // A link, or a picture just picked: shown as it is.
    if (/^(blob:|data:image\/|https:\/\/)/.test(u)) {
      src = u;
      return;
    }
    if (!isRepoPicture(u)) {
      failed = true;
      return;
    }
    let cancelled = false;
    void posterSrc(u).then((s) => {
      if (cancelled) return;
      src = s;
      failed = !s;
    });
    return () => {
      cancelled = true;
    };
  });

  // Small drawn posters (lists, search results) show the title's first letter: the title is
  // written next to them anyway, and long words can't fit.
  const initial = $derived([...movie.title.replace(/^(the|an?)\s+/i, '').replace(/^[^\p{L}\p{N}]+/u, '')][0]?.toUpperCase() ?? '');

  // Wikipedia's pictures allow it: loaded this way, the app can keep them for offline use.
  const cors = $derived(src?.startsWith('https://upload.wikimedia.org/') ? 'anonymous' : undefined);
</script>

<div class="poster" style:width={typeof width === 'number' ? `${width}px` : width}>
  {#if src && !failed}
    <img {src} alt="" crossorigin={cors} loading={eager ? 'eager' : 'lazy'} onerror={() => (failed = true)} />
  {:else if url && !failed}
    <!-- The picture is on its way. -->
  {:else}
    <div class="drawn" style:background={placeholderColour(movie.title)} aria-hidden="true">
      <span class="title" style:font-size="{(1.3 * titleScale(movie.title)).toFixed(2)}em">{movie.title}</span>
      {#if movie.year}<span class="year">{movie.year}</span>{/if}
      <span class="initial">{initial}</span>
    </div>
  {/if}
  {#if movie.kind === 'show'}<span class="tv" aria-hidden="true">TV</span>{/if}
</div>

<style>
  .poster {
    position: relative;
    aspect-ratio: 2 / 3;
    border-radius: 4px;
    overflow: hidden;
    box-shadow: var(--shadow);
    flex-shrink: 0;
    background: var(--surface-2);
    container-type: inline-size;
  }

  .tv {
    position: absolute;
    top: 5cqi;
    left: 5cqi;
    font-size: clamp(8px, 9cqi, 12px);
    font-weight: 700;
    letter-spacing: 0.04em;
    line-height: 1;
    padding: 0.25em 0.4em;
    border-radius: 3px;
    background: rgb(12 10 16 / 0.78);
    color: #fff;
  }

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  .drawn {
    height: 100%;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    gap: 0.3em;
    padding: 9cqi 9cqi 11cqi;
    color: #f3eff6;
    font-size: 11px;
    font-size: clamp(9px, 10.5cqi, 26px);
    box-shadow: inset 0 0 0 4cqi rgb(255 255 255 / 0.06);
  }

  .title {
    font-family: var(--font-serif);
    font-weight: 700;
    font-size: 1.3em;
    line-height: 1.15;
    overflow-wrap: anywhere;
    display: -webkit-box;
    -webkit-line-clamp: 5;
    line-clamp: 5;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .year {
    opacity: 0.8;
    letter-spacing: 0.04em;
  }

  .initial {
    display: none;
  }

  @container (max-width: 80px) {
    .drawn {
      justify-content: center;
      align-items: center;
    }

    .title,
    .year {
      display: none;
    }

    .initial {
      display: block;
      font-family: var(--font-serif);
      font-weight: 700;
      font-size: 42cqi;
      line-height: 1;
      opacity: 0.9;
    }
  }
</style>
