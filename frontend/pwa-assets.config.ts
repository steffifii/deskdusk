import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config'

// Regenerate icons with: npx pwa-assets-generator
export default defineConfig({
  preset: {
    ...minimal2023Preset,
    transparent: { ...minimal2023Preset.transparent, padding: 0 },
    maskable: { ...minimal2023Preset.maskable, padding: 0, resizeOptions: { background: '#0b3a86' } },
    apple: { ...minimal2023Preset.apple, padding: 0, resizeOptions: { background: '#0b3a86' } },
  },
  images: ['public/logo.svg'],
})
