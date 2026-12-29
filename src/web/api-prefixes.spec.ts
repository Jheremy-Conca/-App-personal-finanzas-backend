import { readFileSync } from 'node:fs';
import { API_PREFIXES } from './serve-web.js';

describe('API_PREFIXES', () => {
  it('incluye la primera parte de cada ruta de la API (si falta, el servidor la confunde con una pantalla)', () => {
    const doc = JSON.parse(readFileSync('openapi.json', 'utf8')) as {
      paths: Record<string, unknown>;
    };
    const first = new Set(Object.keys(doc.paths).map((p) => p.split('/')[1]));
    const missing = [...first].filter((s) => !API_PREFIXES.includes(s ?? ''));
    expect(missing).toEqual([]);
  });
});
