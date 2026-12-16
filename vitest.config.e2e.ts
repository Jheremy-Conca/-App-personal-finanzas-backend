import 'dotenv/config';
import { defineConfig } from 'vitest/config';

const testUrl = process.env.DATABASE_URL_TEST;
if (!testUrl) throw new Error('Falta DATABASE_URL_TEST en .env (base de datos solo para pruebas)');

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    globalSetup: ['./test/global-setup.ts'],
    fileParallelism: false, // todas las pruebas comparten una base de datos
    testTimeout: 30_000,
    hookTimeout: 30_000,
    // Las pruebas usan SIEMPRE la base de pruebas, nunca la real.
    env: { DATABASE_URL: testUrl, NODE_ENV: 'test', WEB_ORIGIN: 'http://localhost:3001' },
  },
});
