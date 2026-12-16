# finanzas-api

API de finanzas personales para **un solo usuario** (Perú: soles, zona horaria America/Lima).
NestJS 12 · TypeScript estricto · PostgreSQL 17 · Prisma 7 · OpenAPI (Swagger).

> Estado: **Fase 1** (estructura y modelo de datos). Solo existe `GET /health`.

## Requisitos
Node ≥ 22.18, npm, Docker (para PostgreSQL local).

## Puesta en marcha
```bash
cp .env.example .env        # y edita contraseñas / secretos
npm install
npm run db:up               # PostgreSQL en Docker (127.0.0.1:5432)
npm run db:migrate          # aplica migraciones y genera el cliente Prisma
npm run start:dev           # http://localhost:3000  ·  docs en /docs  ·  /openapi.json
```

## Comandos
| Comando | Qué hace |
|---|---|
| `npm run lint` | oxlint (con tipos) |
| `npm run typecheck` | TypeScript sin emitir |
| `npm test` / `npm run test:e2e` | pruebas unitarias / de integración (Vitest) |
| `npm run build` | compila a `dist/` |

## Reglas del proyecto
Dinero en céntimos enteros · saldos calculados desde movimientos · transferencias ≠ gastos · operaciones de dinero en transacción. Ver [docs/modelo-de-datos.md](docs/modelo-de-datos.md).

## Seguridad
Sin secretos en Git (`.env` ignorado). Autenticación (Argon2, cookie httpOnly/secure/sameSite, CSRF, límite de intentos) llega en la Fase 2.
