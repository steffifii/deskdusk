/**
 * The DeskDusk mark: a rounded tile with a bold "D" cut out of it.
 * Drawn on a 100 × 100 grid. The same shapes are used for the animated liquid logo
 * (as the shader's mask), the static fallback and the app icons in public/.
 */
export const TILE_PATH = 'M26 2H74C88 2 98 12 98 26V74C98 88 88 98 74 98H26C12 98 2 88 2 74V26C2 12 12 2 26 2Z'
/** Outer edge of the D, then its counter (the hole inside). Fill with the even-odd rule. */
export const GLYPH_PATH = 'M27 24H51C68.5 24 79 35 79 50C79 65 68.5 76 51 76H27Z M41.5 37V63H50C59 63 64 58 64 50C64 42 59 37 50 37Z'

/** Colours of the mark: the metal tile (light to dark stops) and the "D" that shows through the cut-out. */
export const MARK = {
  day: { metal: ['#ffd9cf', '#ff7f6e', '#ffc2b4', '#c9473c', '#ffb3a3'], glyph: '#fff6f2' },
  dusk: { metal: ['#ddd0ff', '#8c5cf6', '#c9b5ff', '#4c2ea0', '#b9a0ff'], glyph: '#f3edff' },
} as const
