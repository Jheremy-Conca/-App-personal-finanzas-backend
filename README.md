# finanzas-api

API de finanzas personales para **un solo usuario** (Perú: soles, zona horaria America/Lima).
NestJS 12 · TypeScript estricto · PostgreSQL 17 · Prisma 7 · OpenAPI (Swagger).

> Estado: **Fase 4**: autenticación, fondos y metas (con fecha estimada), movimientos, préstamo, plan mensual (día de pago y plan vs real), resumen de inicio, seed y pruebas.

## Requisitos
Node ≥ 22.18, npm, Docker (para PostgreSQL local).

## Puesta en marcha
```bash
cp .env.example .env        # y edita contraseñas / secretos
npm install
npm run db:up               # PostgreSQL en Docker (127.0.0.1:5432)
npm run db:migrate          # aplica migraciones y genera el cliente Prisma
npm run db:seed            # datos iniciales (solo en base vacía)
npm run user:create         # crea TU usuario (pide usuario y contraseña ≥ 12 caracteres)
npm run start:dev           # http://localhost:3000  ·  docs en /docs  ·  /openapi.json (solo en desarrollo)
```

No hay registro público: el único usuario se crea con `npm run user:create`.

## Comandos
| Comando | Qué hace |
|---|---|
| `npm run lint` | oxlint (con tipos) |
| `npm run typecheck` | TypeScript sin emitir |
| `npm test` | pruebas unitarias |
| `npm run test:e2e` | pruebas de integración (usan la base `finanzas_test`, nunca la real) |
| `npm run build` | compila a `dist/` |

## Reglas del proyecto
Dinero en céntimos enteros · saldos calculados desde movimientos · transferencias ≠ gastos · operaciones de dinero en transacción. Ver [docs/modelo-de-datos.md](docs/modelo-de-datos.md).

## Endpoints (todos exigen sesión salvo `/health` y `/auth/login`)
| Ruta | Para qué |
|---|---|
| `POST /auth/login` · `GET /auth/me` · `POST /auth/logout` | sesión |
| `GET /funds` | fondos con saldo calculado y metas (% de avance) |
| `GET /categories` | categorías |
| `POST/GET/PATCH/DELETE /movements` | registrar, buscar/filtrar, editar y eliminar |
| `GET /summary` | datos de la pantalla de inicio |
| `GET /plans` · `GET /plans/:mes` · `POST /plans/:mes/confirm` | plan mensual: lista, detalle planeado vs real, y confirmación del día de pago (todo o nada; 409 si falta dinero) |
| `GET /reports/spending-by-category?from&to` | gastos (solo `EXPENSE`) por categoría con porcentaje |
| `GET /reports/savings-evolution?from=AAAA-MM&to=AAAA-MM` | saldo de cierre de cada mes por fondo de ahorro + total (máx. 60 meses) |
| `GET /export/json` · `GET /export/csv/:dataset` | respaldo completo; CSV de `movimientos`, `fondos`, `metas`, `plan`, `prestamo` (UTF-8 con BOM, protegido contra fórmulas de Excel) |
| `POST /import/json` | restaura desde el JSON exportado: body `{ "confirm": "RESTAURAR", "backup": {…} }`. Valida todo y **reemplaza todos los datos financieros** en una sola transacción (si algo falla, no cambia nada). No toca usuario ni sesiones |
| `GET /loan` · `PATCH /loan/interest` | préstamo: deuda, pagos, fecha estimada de término, interés (0 por defecto) |

Al confirmar un mes, el plan original se conserva y tus ajustes se guardan aparte (`confirmedCents`); cada movimiento queda vinculado a su línea y a su plan, por eso "Plan vs Real" sigue funcionando aunque edites un movimiento o cobres en otro mes. `openapi.json` se regenera con `npm run openapi:export`.

## Publicar en un solo origen (sin dominio propio)
Si defines `WEB_DIST_DIR` (carpeta con la web compilada: en el frontend `NUXT_PUBLIC_API_BASE= npm run generate` → `.output/public`), el mismo servidor entrega la web y la API. Así la cookie `SameSite=Strict` funciona sin comprar dominio. Sin esa variable, la API funciona como siempre. Guía paso a paso: [docs/publicar-un-solo-origen.md](docs/publicar-un-solo-origen.md). Revisión de seguridad: [docs/seguridad-y-publicacion.md](docs/seguridad-y-publicacion.md).

## Seguridad
- Contraseña con **Argon2id**; mínimo 12 caracteres; un solo usuario.
- Sesión en cookie **httpOnly**, **SameSite=Strict** y **Secure** en producción (`__Host-sid`). En la base solo se guarda el *hash* del token.
- **CSRF**: toda petición que cambia datos exige la cabecera `X-CSRF-Token` (se entrega en el login) y, si el navegador manda `Origin`, debe ser `WEB_ORIGIN`.
- **Límite de intentos** de login: 5 fallos por IP / 15 min (30 en total).
- Cabeceras de seguridad con Helmet; validación estricta de entradas (campos desconocidos se rechazan).
- Sin secretos en Git (`.env` ignorado). Sin conexión a bancos ni datos de tarjetas.

## Pruebas
`npm run test:e2e` incluye la **comprobación de cierre 2027** (`test/plan-2027.e2e-spec.ts`): confirma los 12 meses, hace las compras y verifica emergencia 3200, meta grande 2417, estudios 651 y deuda 0.
