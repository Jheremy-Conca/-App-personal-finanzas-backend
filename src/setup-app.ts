import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';

/** Configuración común de la app (la usan main.ts y las pruebas). */
export function setupApp(app: INestApplication): void {
  app.use(helmet());
  // Los respaldos pueden pesar más que el límite por defecto (100 kb)
  (
    app as unknown as { useBodyParser?: (type: string, opts: object) => void }
  ).useBodyParser?.('json', { limit: '10mb' });
  app.use(cookieParser());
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
    .setDescription(
      'Finanzas personales. Dinero en céntimos (enteros). Sesión por cookie; en POST/PATCH/DELETE enviar X-CSRF-Token.',
    )
    .setVersion('0.1.0')
    .addCookieAuth('sid')
    .build();
  return SwaggerModule.createDocument(app, config);
}
