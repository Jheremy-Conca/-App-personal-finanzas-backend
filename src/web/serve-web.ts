import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express';

/** Primer tramo de las rutas de la API: lo que empieza así NUNCA se responde con la web. */
export const API_PREFIXES = [
  'auth',
  'health',
  'funds',
  'categories',
  'movements',
  'loan',
  'receivables',
  'summary',
  'plans',
  'reports',
  'export',
  'import',
  'docs',
  'openapi.json',
];

/** Hashes (sha256) de los <script> en línea de todos los .html: la CSP los autoriza sin abrir 'unsafe-inline'. */
export function inlineScriptHashes(root: string): string[] {
  const hashes = new Set<string>();
  const visit = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) visit(path);
      else if (entry.name.endsWith('.html')) {
        const html = readFileSync(path, 'utf8');
        for (const m of html.matchAll(
          /<script(?![^>]*\ssrc=)([^>]*)>([\s\S]*?)<\/script>/g,
        )) {
          const attrs = m[1] ?? '';
          const body = m[2] ?? '';
          // El JSON de datos no se ejecuta; el resto (importmap, módulos en línea) sí
          if (!body.trim() || /type="application\/json"/.test(attrs)) continue;
          hashes.add(
            `'sha256-${createHash('sha256').update(body).digest('base64')}'`,
          );
        }
      }
    }
  };
  visit(root);
  return [...hashes];
}

/**
 * Entrega la web ya compilada (`npm run generate` del frontend) desde el mismo servidor de la API.
 * Así web y API comparten origen y la cookie SameSite=Strict funciona sin dominio propio.
 * Debe llamarse ANTES de `app.init()`/`listen()`. Devuelve false si no hay carpeta.
 */
export function setupWeb(
  app: INestApplication,
  dir: string | undefined,
): boolean {
  if (!dir) return false;
  const root = resolve(dir);
  const shell = join(root, '200.html');
  if (!existsSync(shell)) {
    throw new Error(`WEB_DIST_DIR no contiene 200.html: ${root}`);
  }

  const isApi = (path: string) =>
    API_PREFIXES.includes(path.split('/')[1] ?? '');

  // La CSP de Helmet solo permite scripts propios; añadimos los hashes de los scripts en línea de Nuxt.
  const hashes = inlineScriptHashes(root).join(' ');
  app.use((req: Request, res: Response, next: NextFunction) => {
    const csp = res.getHeader('Content-Security-Policy');
    if (hashes && typeof csp === 'string' && !isApi(req.path)) {
      res.setHeader(
        'Content-Security-Policy',
        csp.replace("script-src 'self'", `script-src 'self' ${hashes}`),
      );
    }
    next();
  });

  // Pantallas de la app (/, recarga o enlace directo, y las rutas que precarga el service worker):
  // cualquier ruta sin extensión fuera de la API recibe la cáscara de la app.
  // Las peticiones de datos (Accept: application/json) nunca reciben HTML.
  app.use((req: Request, res: Response, next: NextFunction) => {
    const last = req.path.split('/').pop() ?? '';
    const wantsJson = (req.headers.accept ?? '').startsWith('application/json');
    if (
      (req.method === 'GET' || req.method === 'HEAD') &&
      !isApi(req.path) &&
      !last.includes('.') &&
      !wantsJson
    ) {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile('200.html', { root });
      return;
    }
    next();
  });
  // Archivos reales (JS, CSS, íconos, manifest...). Los de /_nuxt llevan hash: caché larga.
  app.use(
    express.static(root, {
      index: 'index.html',
      setHeaders(res, filePath) {
        if (filePath.includes(`${join('/', '_nuxt')}`)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        } else if (
          /(sw\.js|workbox-.*\.js|\.html|manifest\.webmanifest)$/.test(filePath)
        ) {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    }),
  );

  return true;
}
