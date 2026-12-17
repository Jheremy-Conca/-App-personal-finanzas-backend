# Fase 6: revisión de seguridad y opciones de publicación

Revisión hecha el 2026-12-16. No se publicó ni se contrató nada.

## 1. Lo que está bien (verificado en el código)
- Contraseña con Argon2id (≥ 12 caracteres); hash falso para que "usuario inexistente" tarde igual que "clave incorrecta".
- Cookie `httpOnly`, `SameSite=Strict`, `Secure` y prefijo `__Host-` en producción; en la base solo se guarda el hash SHA-256 del token.
- CSRF: cabecera `X-CSRF-Token` obligatoria en POST/PATCH/DELETE (comparación en tiempo constante) + comprobación de `Origin`.
- Guard global: todo exige sesión salvo `/health` y `/auth/login`. Sin registro público (usuario por comando, máximo uno).
- Validación estricta (campos desconocidos rechazados), Helmet, Swagger apagado en producción, `WEB_ORIGIN` obligatorio `https://` en producción.
- Sin secretos en Git (`.env` ignorado; solo `.env.example`). El front solo guarda en `localStorage` el tema y la última categoría.
- Sin datos de tarjetas ni claves bancarias; todo manual.

## 2. Hallazgos y qué hacer
| # | Tema | Riesgo | Acción |
|---|---|---|---|
| 1 | `npm audit` backend: `effect` (ReDoS) dentro de `prisma` (herramienta de línea de comandos, `@prisma/config`) | Bajo: no se ejecuta en las peticiones | Esperar versión nueva de Prisma; no usar `audit fix --force` (instala Prisma 6, retrocede) |
| 2 | `npm audit` frontend: `@hey-api/openapi-ts`, `cross-spawn`, `js-yaml`, `tar` (vía Nuxt/Nitro), `minimatch` | Bajo: son herramientas de compilación; el sitio publicado es estático y no las incluye | Actualizar con `npm audit fix` (sin `--force`) al publicar; volver a revisar cada mes |
| 3 | Cookie `SameSite=Strict`: front y API deben estar en el **mismo sitio** (mismo dominio registrable) | Si no, el login no funciona | Ver opciones de publicación |
| 4 | Límite de login en memoria: se reinicia al reiniciar; el cupo global (30) permite que un atacante bloquee 15 min tu login | Medio-bajo (molestia, no acceso) | Aceptado para un usuario. Con proxy, definir `TRUST_PROXY=1` para ver la IP real |
| 5 | El cuerpo JSON de hasta 10 MB se lee antes de comprobar la sesión (solo `/import/json` lo necesita) | Bajo (abuso de recursos) | Mejora opcional: limitar a 10 MB solo esa ruta |
| 6 | Las cabeceras del sitio estático (CSP, etc.) dependen del hosting | Bajo | Añadir archivo `_headers` (Cloudflare/Netlify) al publicar |
| 7 | Sesión fija de 30 días, sin "cerrar otras sesiones" | Bajo | Aceptado; `SESSION_DAYS` configurable |
| 8 | Respaldo JSON contiene todos tus datos | Medio si se pierde el archivo | Guardarlo en lugar privado; no subirlo a nubes públicas |

## 3. Opciones de publicación (gratis o casi gratis; límites a verificar en cada sitio antes de usar)
Requisito: front y API en el mismo sitio (hallazgo 3) y PostgreSQL gestionado.

| Opción | Costo | Límites conocidos | Comentario |
|---|---|---|---|
| A. Dominio propio barato + Cloudflare Pages (front) + API en Render/Fly + Supabase o Neon (BD) | Dominio ≈ US$10/año; resto gratis | Render free: se duerme a los 15 min (primer acceso lento), su Postgres gratis **vence a los 30 días** (usar Supabase o Neon); Neon free: se pausa por inactividad y Supabase free tras ~7 días sin uso; Fly: plan gratis nuevo con tope de uso y tarjeta | Lo más completo; usar `app.` y `api.` del mismo dominio |
| B. Todo en un solo origen: el backend sirve también los archivos estáticos del front | Gratis (sin dominio propio) | Requiere un pequeño cambio de código (no incluido; lo propongo) | Evita el problema de SameSite sin comprar dominio |
| C. Casa/PC propio + Cloudflare Tunnel | Gratis | Depende de que tu PC esté encendido | Solo si aceptas esa dependencia |

Fuentes consultadas (cifras pueden cambiar): flaviocopes.com/hosting-free-tiers, snapdeploy.dev/state-of-free-hosting, agentdeals.dev/hosting-free-tier-comparison-2026.

Antes de publicar: respaldo JSON, `NODE_ENV=production`, `WEB_ORIGIN=https://…`, contraseña larga, `npm run db:migrate` con `prisma migrate deploy`, y repos **privados**.
