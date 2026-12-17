import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { setupApp } from '../src/setup-app.js';
import { setupWeb } from '../src/web/serve-web.js';

describe('Web servida por la API (e2e)', () => {
  let app: INestApplication;
  let dir: string;

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), '.web-'));
    mkdirSync(join(dir, '_nuxt'));
    writeFileSync(
      join(dir, '200.html'),
      '<html>SHELL<script>var a=1</script><script type="application/json">{}</script></html>',
    );
    writeFileSync(join(dir, 'index.html'), '<html>INDEX</html>');
    writeFileSync(join(dir, '_nuxt', 'a.js'), 'console.log(1)');
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    setupWeb(app, dir);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  });

  const get = (path: string, accept?: string) => {
    const r = request(app.getHttpServer()).get(path);
    return accept ? r.set('Accept', accept) : r;
  };

  it('entrega archivos reales con caché larga en /_nuxt', async () => {
    const res = await get('/_nuxt/a.js').expect(200);
    expect(res.headers['cache-control']).toContain('immutable');
  });

  it('en / entrega la cáscara de la app', async () => {
    const res = await get('/', 'text/html').expect(200);
    expect(res.text).toContain('SHELL');
  });

  it('una pantalla de la app (recarga) recibe la cáscara', async () => {
    const res = await get('/movimientos', 'text/html').expect(200);
    expect(res.text).toContain('SHELL');
  });

  it('la CSP autoriza solo los scripts en línea de la web (por hash)', async () => {
    const hash = createHash('sha256').update('var a=1').digest('base64');
    const res = await get('/movimientos', 'text/html').expect(200);
    const csp = String(res.headers['content-security-policy']);
    expect(csp).toContain(`'sha256-${hash}'`);
    const api = await get('/health', 'application/json').expect(200);
    expect(String(api.headers['content-security-policy'])).not.toContain(
      'sha256-',
    );
  });

  it('rutas sin extensión (precarga del service worker) reciben la cáscara con 200', async () => {
    const res = await get('/login').expect(200);
    expect(res.text).toContain('SHELL');
    await get('/_nuxt/no-existe.js').expect(404);
  });

  it('las rutas de la API NO reciben la web', async () => {
    await get('/funds', 'text/html').expect(401);
    await get('/export/json', 'text/html').expect(401);
    await get('/health', 'application/json')
      .expect(200)
      .expect({ status: 'ok' });
  });

  it('una petición de datos a una ruta desconocida da 404, no HTML', async () => {
    await get('/nada', 'application/json').expect(404);
  });

  it('falla claro si la carpeta no tiene 200.html', async () => {
    const empty = mkdtempSync(join(tmpdir(), 'web-empty-'));
    try {
      expect(() => setupWeb(app, empty)).toThrow('WEB_DIST_DIR');
    } finally {
      rmSync(empty, { recursive: true, force: true });
    }
  });

  it('sin WEB_DIST_DIR no hace nada', () => {
    expect(setupWeb(app, undefined)).toBe(false);
  });
});
