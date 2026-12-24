import { defineConfig } from 'vite';

export default defineConfig({
    // Relative paths, so the site also works from a subfolder.
    base: './',
    esbuild: { jsx: 'automatic' },
    build: { chunkSizeWarningLimit: 900 },
});
