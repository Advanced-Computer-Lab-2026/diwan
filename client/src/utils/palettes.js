// Colour palettes chosen on the profile page (components/appearance-panel.jsx). Each mode keeps its
// own choice, so the light and dark lists need not pair up. The colours live in styles/palettes.css;
// `browserBar` is the palette's sidebar colour for the mobile browser bar.
// index.html repeats PALETTE_STORAGE_PREFIX and the browserBar colours: keep them in step.
export const PALETTE_STORAGE_PREFIX = 'diwan:palette-';

export const PALETTES = {
  light: [
    { id: 'diwan', name: 'Diwan', description: 'Cream and teal, the default', browserBar: '#182b43' },
    { id: 'sage', name: 'Sage', description: 'Soft greens, deep green accent', browserBar: '#1d3a2d' },
    { id: 'lavender', name: 'Lavender', description: 'Pale violet, plum accent', browserBar: '#2d2349' },
  ],
  dark: [
    { id: 'midnight', name: 'Midnight', description: 'Blue-grey and teal, the default', browserBar: '#0c141d' },
    { id: 'forest', name: 'Forest', description: 'Green-black, mint accent', browserBar: '#0a120e' },
    { id: 'plum', name: 'Plum', description: 'Aubergine, lilac accent', browserBar: '#120d18' },
  ],
};

// A saved id from the mode's own list wins; anything else falls back to that mode's default
export function resolvePalette(mode, saved) {
  const list = PALETTES[mode] ?? PALETTES.light;
  return list.find((palette) => palette.id === saved) ?? list[0];
}

export function readSavedPalette(mode) {
  try { return resolvePalette(mode, window.localStorage.getItem(PALETTE_STORAGE_PREFIX + mode)); } catch { return resolvePalette(mode, null); }
}

export function readSavedPalettes() {
  return { light: readSavedPalette('light').id, dark: readSavedPalette('dark').id };
}

export function savePalette(mode, id) {
  try { window.localStorage.setItem(PALETTE_STORAGE_PREFIX + mode, id); } catch { /* keep the in-memory choice */ }
}
