import { defineConfig } from 'vitest/config';

// Evita que muchos entornos jsdom compitan por IndexedDB en equipos con numerosos núcleos.
export default defineConfig({ test: { maxWorkers: 4 } });
