import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const root = path.resolve(import.meta.dirname, '..');

export default defineConfig({
  plugins: [react()],
  resolve: {
    // The playground runs the package's source, so an edit there shows up here at once.
    alias: [
      { find: '@questra-ai/osl-flow/react/osl', replacement: path.join(root, 'src/react/osl.tsx') },
      { find: '@questra-ai/osl-flow/react', replacement: path.join(root, 'src/react/index.ts') },
      { find: '@questra-ai/osl-flow/styles.css', replacement: path.join(root, 'src/styles.css') },
      { find: /^@questra-ai\/osl-flow$/, replacement: path.join(root, 'src/index.ts') },
      { find: '@cdktf/hcl2json', replacement: path.join(root, 'src/browser-parser-stub.ts') },
      { find: '#osl-examples', replacement: path.join(root, 'node_modules/@questra-ai/osl/examples') },
    ],
    dedupe: ['react', 'react-dom'],
  },
  // The parser starts a Go runtime beside it, which must stay a module of its own.
  optimizeDeps: { exclude: ['@questra-ai/osl'], include: ['acorn', 'zod'] },
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
});
