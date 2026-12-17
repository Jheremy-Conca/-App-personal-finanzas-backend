# Publicar sin dominio propio (un solo servidor para web + API)

Costo: **gratis**, con límites. **Estos pasos los haces tú** (crear cuentas, subir código). Los repos pueden ser públicos (en Git no hay secretos; la carpeta `web/` es solo la web compilada). Los secretos (`DATABASE_URL`, contraseña de la base) van **solo** como variables en Render, nunca en Git. Antes de publicar, haz un respaldo JSON desde Más → Respaldo.

## Piezas
| Pieza | Servicio sugerido | Límites a tener en cuenta (verifica en su web antes de usar) |
|---|---|---|
| Servidor (API + web) | Render (Web Service gratis) | Se duerme tras 15 min sin visitas (el primer acceso tarda ~1 min); horas mensuales limitadas |
| Base de datos | Supabase (PostgreSQL gratis) | En el plan gratis el proyecto se pausa tras ~7 días sin uso y hay que reactivarlo a mano; almacenamiento limitado (verifica en su web) |

No uses el PostgreSQL gratis de Render: vence a los 30 días.

## Pasos
1. **Base**: crea un proyecto en Supabase (guarda la contraseña de la base que te pide; es un secreto). Luego pulsa **Connect** y copia la cadena del **Session pooler** (puerto 5432, modo sesión). Sirve para Render (IPv4) y para las migraciones de Prisma. Evita la del modo *transaction* (puerto 6543): puede fallar con `prisma migrate deploy`. No uses ni compartas la clave `anon` de Supabase: la app se conecta directo a Postgres y no usa su API.
2. **Compila la web** (en tu PC, repo frontend), con la API en el mismo origen:
   ```bash
   NUXT_PUBLIC_API_BASE= npm run generate
   ```
   Sale en `.output/public`.
3. **Une web y API en el repo backend**: copia `.output/public` a una carpeta `web/` dentro del repo backend y **súbela a tu repo privado** (así Render la tiene). Cada vez que cambie el frontend, repites 2 y 3.
4. **Servicio en Render** (repo backend):
   - Build: `npm ci --legacy-peer-deps --include=dev && npx prisma generate && npm run build` (el `--include=dev` es necesario: con `NODE_ENV=production` Render omitiría las herramientas de compilación y el build fallaría).
   - Start: `npx prisma migrate deploy && node dist/main`
   - Variables: `NODE_ENV=production`, `NODE_VERSION=22`, `DATABASE_URL=<cadena del Session pooler de Supabase>`, `WEB_ORIGIN=https://<tu-servicio>.onrender.com`, `WEB_DIST_DIR=web`, `TRUST_PROXY=1`, `SESSION_DAYS=30`.
5. **Crea tu usuario** (una sola vez) con el Shell de Render o desde tu PC apuntando a la base de Supabase: `npm run user:create`. Luego `npm run db:seed` solo si quieres los datos iniciales.
6. Entra a `https://<tu-servicio>.onrender.com`, inicia sesión e instala la app desde el menú del navegador.

## Verificación
- `https://<tu-servicio>.onrender.com/health` responde `{"status":"ok"}`.
- `/docs` y `/openapi.json` no existen en producción.
- La cookie se llama `__Host-sid` (Herramientas del navegador → Aplicación → Cookies).

## Qué NO hace esto
No cuentes con backups automáticos de Supabase en el plan gratis: usa **Más → Respaldo → JSON** con regularidad.
