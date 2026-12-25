import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
import { site } from './site.config.mjs';

export default defineConfig({
  site: site.url,
  trailingSlash: 'never',
  // Emits services.html rather than services/index.html, so Cloudflare Pages
  // serves /services directly instead of redirecting to /services/.
  build: { format: 'file' },
  integrations: [sitemap({ filter: (page) => !page.includes('/connect/received') })],
  vite: { plugins: [tailwindcss()] },
});
