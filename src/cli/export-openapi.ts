import { writeFileSync } from 'node:fs';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { buildOpenApiDocument, setupApp } from '../setup-app.js';

/** Escribe openapi.json (el frontend genera su cliente HTTP desde este archivo). No abre puertos. */
process.env.DATABASE_URL ??= 'postgresql://x:x@localhost:5432/x'; // no se conecta: solo describe la API
const app = await NestFactory.create(AppModule, { logger: false });
setupApp(app);
writeFileSync(
  'openapi.json',
  `${JSON.stringify(buildOpenApiDocument(app), null, 2)}\n`,
);
await app.close();
console.log('openapi.json actualizado');
