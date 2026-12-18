import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-svelte'],
  vite: () => ({
    plugins: [tailwindcss()],
  }),
  zip: {
    excludeSources: ['AGENTS.md', 'ARCHITECTURE.md', 'PRD.md', 'TASKS.md', 'docs/**'],
  },
  manifest: ({ browser }) => ({
    name: 'Larpbook Hider',
    description: 'Hide Facebook posts matching keywords, phrases, or regex patterns.',
    permissions: ['storage', 'alarms', 'activeTab'],
    ...(browser === 'firefox'
      ? {
          browser_specific_settings: {
            gecko: {
              id: 'larpbook-hider@lbh.ext',
              strict_min_version: '140.0',
              data_collection_permissions: {
                required: ['none'],
              },
            },
          },
        }
      : {}),
  }),
});
