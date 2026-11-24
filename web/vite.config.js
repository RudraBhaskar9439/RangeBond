import { defineConfig } from 'vitest/config';

export default defineConfig({
  build: {
    target: 'es2022',
    rollupOptions: {
      output: { manualChunks: { react: ['react', 'react-dom/client'], charts: ['lightweight-charts'] } }
    }
  },
  test: {
    coverage: {
      include: ['src/**/*.{js,jsx}'],
      thresholds: { statements: 100, branches: 100, functions: 100, lines: 100 }
    }
  }
});
