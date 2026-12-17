# Publicar sin dominio propio (un solo servidor para web + API)

Costo: **gratis**, con límites. **Estos pasos los haces tú** (crear cuentas, subir código). Antes de subir nada: repos **privados**, y haz un respaldo JSON desde Más → Respaldo.

## Piezas
| Pieza | Servicio sugerido | Límites a tener en cuenta (verifica en su web antes de usar) |
|---|---|---|
| Servidor (API + web) | Render (Web Service gratis) | Se duerme tras 15 min sin visitas (el primer acceso tarda ~1 min); horas mensuales limitadas |
| Base de datos | Neon (PostgreSQL gratis) | Se pausa por inactividad (despierta sola); almacenamiento y horas de cómputo limitados |

No uses el PostgreSQL gratis de Render: vence a los 30 días.

## Pasos
1. **Base**: crea un proyecto en Neon y copia la cadena de conexión (`postgresql://...?sslmode=require`).
2. **Compila la web** (en tu PC, repo frontend), con la API en el mismo origen:
   ```bash
   NUXT_PUBLIC_API_BASE= npm run generate
   ```
   Sale en `.output/public`.
3. **Une web y API en el repo backend**: copia `.output/public` a una carpeta `web/` dentro del repo backend y **súbela a tu repo privado** (así Render la tiene). Cada vez que cambie el frontend, repites 2 y 3.
4. **Servicio en Render** (repo backend):
   - Build: `npm ci --legacy-peer-deps && npx prisma generate && npm run build`
   - Start: `npx prisma migrate deploy && node dist/main`
   - Variables: `NODE_ENV=production`, `DATABASE_URL=<la de Neon>`, `WEB_ORIGIN=https://<tu-servicio>.onrender.com`, `WEB_DIST_DIR=web`, `TRUST_PROXY=1`, `SESSION_DAYS=30`.
5. **Crea tu usuario** (una sola vez) con el Shell de Render o desde tu PC apuntando a la base de Neon: `npm run user:create`. Luego `npm run db:seed` solo si quieres los datos iniciales.
6. Entra a `https://<tu-servicio>.onrender.com`, inicia sesión e instala la app desde el menú del navegador.

## Verificación
- `https://<tu-servicio>.onrender.com/health` responde `{"status":"ok"}`.
- `/docs` y `/openapi.json` no existen en producción.
- La cookie se llama `__Host-sid` (Herramientas del navegador → Aplicación → Cookies).

## Qué NO hace esto
No hay backups automáticos de Neon en el plan gratis más allá de lo que ofrezca: usa **Más → Respaldo → JSON** con regularidad.
