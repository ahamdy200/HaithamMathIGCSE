import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { existsSync, readdirSync } from 'node:fs';
import {defineConfig} from 'vite';

export default defineConfig(({ command }) => {
  if (command === 'build') {
    const publicAssets = path.join(import.meta.dirname, 'public/assets/aistudio');
    const publicAnswerKey = 'order-of-operations-model-answer-key_202610250939_18187_be349899.pdf';
    if (readdirSync(publicAssets).some((name) => name !== publicAnswerKey)) {
      throw new Error('Only the approved model answer key may be published from public/assets/aistudio.');
    }
  }

  const hasCustomDomain = existsSync(path.join(import.meta.dirname, 'public/CNAME'));

  return {
    base: process.env.GITHUB_PAGES && !hasCustomDomain ? '/HaithamMathIGCSE/' : '/',
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname || process.cwd(), '.'),
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/katex')) return 'vendor-katex';
            if (id.includes('node_modules/lucide-react')) return 'vendor-icons';
            if (id.includes('node_modules/react-dom') || id.includes('node_modules/react/')) {
              return 'vendor-react';
            }
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Ignore runtime state & uploaded PDF assets so background grading saves never trigger HMR reloads
      watch:
        process.env.DISABLE_HMR === 'true'
          ? null
          : {
              ignored: ['**/data/**', '**/public/assets/**'],
            },
    },
  };
});
