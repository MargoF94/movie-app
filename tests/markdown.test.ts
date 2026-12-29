// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { markdownText, renderMarkdown } from '../src/lib/markdown';

describe('renderMarkdown', () => {
  it('cleans what it shows, and hides spoilers until tapped', () => {
    const html = renderMarkdown('**Bold** <img src=x onerror=alert(1)> <script>alert(2)</script> ||the twist||');
    expect(html).toContain('<strong>Bold</strong>');
    expect(html).not.toContain('onerror');
    expect(html).not.toContain('<script');
    expect(html).toContain('class="spoiler"');
  });
});

describe('markdownText', () => {
  it('keeps the words, drops the marks, and keeps spoilers hidden', () => {
    expect(markdownText('# Autumn\n\nMovies for **rainy** days, [and more](https://example.org).\n\n- one\n- two')).toBe(
      'Autumn Movies for rainy days, and more. one two',
    );
    expect(markdownText('The end: ||everyone was a ghost||.')).toBe('The end: (spoiler).');
    expect(markdownText('<script>alert(1)</script>Safe')).toBe('Safe');
  });
});
