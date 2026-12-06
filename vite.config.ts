import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  // Served from https://<user>.github.io/energy-utilisation/ on GitHub Pages
  base: process.env.GITHUB_PAGES ? '/energy-utilisation/' : '/',
  plugins: [svelte()],
  test: {
    include: ['src/**/*.test.ts'],
  },
})
