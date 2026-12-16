import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

/** Configuración común de la app (la usan main.ts y las pruebas). */
export function setupApp(app: INestApplication): void {
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // descarta campos no declarados
      forbidNonWhitelisted: true, // y rechaza la petición si llegan
      transform: true,
    }),
  );
}

export function buildOpenApiDocument(app: INestApplication) {
  const config = new DocumentBuilder()
    .setTitle('Finanzas API')
    .setDescription('Finanzas personales. Dinero en céntimos (enteros).')
    .setVersion('0.1.0')
    .build();
  return SwaggerModule.createDocument(app, config);
}
