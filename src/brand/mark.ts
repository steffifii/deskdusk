/**
 * The DeskDusk mark: a rounded tile with a bold "D" cut out of it.
 * Drawn on a 100 × 100 grid. The same shapes are used for the animated liquid logo
 * (as the shader's mask), the static fallback and the app icons in public/.
 */
export const TILE_PATH = 'M26 2H74C88 2 98 12 98 26V74C98 88 88 98 74 98H26C12 98 2 88 2 74V26C2 12 12 2 26 2Z'
/** A script "D" (traced from Dancing Script Bold, SIL Open Font License). Fill with the nonzero rule. */
export const GLYPH_PATH = "M34.71 83L34.71 83Q31.84 83 29.27 82.22Q26.69 81.45 24.81 78.91L24.81 78.91Q25.06 76.95 26.00 73.19Q26.94 69.42 28.33 64.64Q29.72 59.86 31.27 54.78Q32.83 49.71 34.34 45.09Q35.85 40.47 37.04 37.00Q38.22 33.52 38.80 31.97L38.80 31.97Q39.04 31.31 39.61 30.00Q40.19 28.70 41.09 27.30Q41.99 25.91 43.17 24.97Q44.36 24.03 45.75 24.03L45.75 24.03Q47.14 24.03 48.86 25.18L48.86 25.18Q46.32 30.90 43.74 37.90Q41.17 44.89 38.84 52.29Q36.51 59.69 34.58 66.68Q32.66 73.68 31.43 79.48L31.43 79.48Q32.09 79.73 33.28 79.85Q34.46 79.97 35.52 79.97L35.52 79.97Q40.84 79.97 45.67 77.40Q50.49 74.82 54.54 70.53Q58.59 66.23 61.61 60.88Q64.64 55.52 66.28 49.88Q67.91 44.23 67.91 39.08L67.91 39.08Q67.91 32.46 65.66 28.33Q63.41 24.20 59.49 22.28Q55.56 20.35 50.49 20.35L50.49 20.35Q45.17 20.35 40.92 22.28Q36.67 24.20 34.26 27.51Q31.84 30.82 31.84 35.07L31.84 35.07Q31.84 35.97 32.01 37.00Q32.17 38.02 32.58 39.00L32.58 39.00Q29.06 39.00 27.55 37.49Q26.04 35.97 26.04 33.77L26.04 33.77Q26.04 30.90 28.12 27.96Q30.21 25.01 33.93 22.52Q37.65 20.03 42.56 18.51Q47.46 17.00 53.19 17.00L53.19 17.00Q61.20 17.00 66.03 20.07Q70.86 23.13 73.02 28.33Q75.19 33.52 75.19 39.90L75.19 39.90Q75.19 46.93 72.94 53.35Q70.69 59.77 66.72 65.17Q62.76 70.57 57.57 74.58Q52.37 78.58 46.52 80.79Q40.68 83 34.71 83Z"
/** Outline width (in the 100 grid) that thickens the D so it holds up at icon sizes. */
export const GLYPH_STROKE = 2.6

/** Colours of the mark: the metal tile (light to dark stops) and the "D" that shows through the cut-out. */
export const MARK = {
  day: { metal: ['#ffd9cf', '#ff7f6e', '#ffc2b4', '#c9473c', '#ffb3a3'], glyph: '#fff6f2' },
  dusk: { metal: ['#ddd0ff', '#8c5cf6', '#c9b5ff', '#4c2ea0', '#b9a0ff'], glyph: '#f3edff' },
} as const
