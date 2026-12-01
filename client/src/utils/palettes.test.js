import { describe, expect, it } from 'vitest';
import { PALETTES, resolvePalette } from './palettes.js';

describe('resolvePalette', () => {
  it('returns the saved palette from the same mode', () => {
    expect(resolvePalette('light', 'sage').id).toBe('sage');
    expect(resolvePalette('dark', 'plum').id).toBe('plum');
  });

  it('falls back to the mode default for missing, unknown, or other-mode ids', () => {
    expect(resolvePalette('light', null).id).toBe('diwan');
    expect(resolvePalette('light', 'neon').id).toBe('diwan');
    expect(resolvePalette('light', 'forest').id).toBe('diwan');
    expect(resolvePalette('dark', 'lavender').id).toBe('midnight');
  });

  it('keeps ids unique across both modes', () => {
    const ids = [...PALETTES.light, ...PALETTES.dark].map((palette) => palette.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
