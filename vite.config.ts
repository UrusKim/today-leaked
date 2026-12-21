import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const kstIso = new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString();
const lastUpdatedDate = kstIso.slice(0, 10).replace(/-/g, '.');
const lastUpdated = `${lastUpdatedDate} ${kstIso.slice(11, 16)}`;

export default defineConfig({
  plugins: [react()],
  define: {
    __LAST_UPDATED__: JSON.stringify(lastUpdated),
    __LAST_UPDATED_DATE__: JSON.stringify(lastUpdatedDate),
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
