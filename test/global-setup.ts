import { execSync } from 'node:child_process';

export default function setup(): void {
  const url = process.env.DATABASE_URL_TEST;
  if (!url) throw new Error('Falta DATABASE_URL_TEST');
  const dbName = new URL(url).pathname.replace('/', '');
  // Protección: las pruebas vacían tablas; jamás sobre una base que no sea de pruebas.
  if (!dbName.endsWith('_test')) {
    throw new Error(
      `DATABASE_URL_TEST debe apuntar a una base cuyo nombre termine en _test (es "${dbName}")`,
    );
  }
  execSync('npx prisma migrate deploy', {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: url },
  });
}
