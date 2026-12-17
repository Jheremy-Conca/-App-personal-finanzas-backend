import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { SwaggerModule } from '@nestjs/swagger';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { loadEnv } from './config/env.js';
import { buildOpenApiDocument, setupApp } from './setup-app.js';
import { setupWeb } from './web/serve-web.js';

async function bootstrap() {
  const env = loadEnv();
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  setupApp(app);
  if (process.env.TRUST_PROXY)
    app.set('trust proxy', Number(process.env.TRUST_PROXY));
  app.enableCors({ origin: env.webOrigin, credentials: true });
  setupWeb(app, process.env.WEB_DIST_DIR);
  // La documentación pública solo en desarrollo
  if (!env.isProduction) {
    SwaggerModule.setup('docs', app, buildOpenApiDocument(app), {
      jsonDocumentUrl: 'openapi.json',
    });
  }
  await app.listen(env.port);
}
await bootstrap();
