<div align="center">

# Finanzas · API

**Backend de una app de finanzas personales para una sola persona.**
Ingresos, gastos, ahorro por fondos, metas y un préstamo, en soles (S/) y con la hora de Lima.

![NestJS](https://img.shields.io/badge/NestJS-12-E0234E?logo=nestjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-estricto-3178C6?logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Prisma_7-336791?logo=postgresql&logoColor=white)
![OpenAPI](https://img.shields.io/badge/OpenAPI-Swagger-85EA2D?logo=swagger&logoColor=black)
![Pruebas](https://img.shields.io/badge/pruebas-31_unitarias_·_80_e2e-2EA44F)

<img src="docs/img/portada.png" alt="La app web que usa esta API: inicio, anotar un gasto, fondos y metas, reportes" width="900">

<sub>La web (repositorio <a href="https://github.com/Jheremy-Conca/-App-personal-finanzas-frontend">finanzas-web</a>) consume esta API. Las capturas usan datos de ejemplo.</sub>

</div>

---

## Contenido
- [Qué hace](#qué-hace)
- [Arquitectura](#arquitectura)
- [Modelo de datos](#modelo-de-datos)
- [Puesta en marcha](#puesta-en-marcha)
- [Variables de entorno](#variables-de-entorno)
- [Comandos](#comandos)
- [Endpoints](#endpoints)
- [Reglas del dinero](#reglas-del-dinero)
- [Seguridad](#seguridad)
- [Pruebas](#pruebas)
- [Publicación](#publicación)
- [Estructura del proyecto](#estructura-del-proyecto)
- [Documentación](#documentación)

## Qué hace
- **Fondos y metas:** el dinero se reparte en fondos (Disponible, Gastos personales, Emergencia, etc.). Cada saldo se **calcula** desde los movimientos y cada meta muestra su avance y una fecha estimada.
- **Movimientos:** gastos, ingresos, transferencias entre fondos, pagos del préstamo y ajustes. Se pueden buscar, filtrar, editar y eliminar.
- **Día de pago:** se ingresa el sueldo, la API propone el reparto del mes, se ajusta y se confirma. Avisa si sobra o falta dinero.
- **Plan mensual:** compara lo **planeado** con lo **real** de cada mes.
- **Préstamo:** pagos, deuda restante, fecha estimada de término e interés opcional (0 por defecto).
- **Categorías:** agregar, renombrar u ocultar (sin perder el historial).
- **Reportes:** gastos por categoría y evolución del ahorro.
- **Respaldo:** exportación a JSON y CSV, y restauración desde el JSON.

Es una app de **un solo usuario**: no hay registro público y la cuenta se crea con un comando. No se conecta a bancos ni guarda datos de tarjetas: todo se registra a mano.

## Arquitectura
```mermaid
flowchart LR
    T["📱 Celular<br/>PWA instalada"] -->|HTTPS · cookie de sesión| S
    subgraph S["Servidor (un solo origen)"]
        direction TB
        W["Web estática<br/>(carpeta web/)"]
        A["API NestJS<br/>auth · fondos · movimientos<br/>plan · préstamo · reportes"]
    end
    A -->|Prisma| D[("PostgreSQL")]
```
La API puede servir también la web compilada (`WEB_DIST_DIR`). Así la cookie `SameSite=Strict` funciona **sin comprar un dominio**: web y API comparten el mismo origen. Detalles en [docs/publicar-un-solo-origen.md](docs/publicar-un-solo-origen.md).

## Modelo de datos
No existe una columna de saldo: el saldo de un fondo es la suma de sus entradas menos sus salidas.

```mermaid
erDiagram
    USER ||--o{ SESSION : tiene
    FUND ||--o{ GOAL : "tiene metas"
    FUND ||--o{ MOVEMENT : "origen o destino"
    CATEGORY ||--o{ MOVEMENT : clasifica
    LOAN ||--o{ MOVEMENT : "recibe pagos"
    MONTHLY_PLAN ||--o{ PLAN_LINE : contiene
    MONTHLY_PLAN ||--o{ MOVEMENT : genera
    PLAN_LINE ||--o{ MOVEMENT : genera
    FUND ||--o{ PLAN_LINE : "destino del reparto"
    CATEGORY ||--o{ PLAN_LINE : "gasto fijo"

    FUND {
        string name
        enum kind "AVAILABLE · PERSONAL · SAVINGS · CTS"
    }
    MOVEMENT {
        enum type "OPENING · INCOME · EXPENSE · TRANSFER · LOAN_PAYMENT · ADJUSTMENT"
        date occurredOn
        int amountCents
    }
    LOAN {
        int principalCents
        int monthlyInterestBps
    }
    MONTHLY_PLAN {
        date month
        int salaryCents
        enum status "DRAFT · CONFIRMED"
    }
```

| Tipo de movimiento | Origen | Destino | Efecto |
|---|---|---|---|
| `OPENING` | – | fondo | Saldo inicial (no cuenta como ingreso en reportes) |
| `INCOME` | – | fondo | Entra dinero de afuera (sueldo, gratificación) |
| `EXPENSE` | fondo | – | Gasto real, con categoría |
| `TRANSFER` | fondo | fondo | Reparto o ahorro. **No es un gasto** |
| `LOAN_PAYMENT` | fondo | – | Baja el fondo **y** la deuda |
| `ADJUSTMENT` | uno de los dos | | Corrección explícita, con nota obligatoria |

Más detalle en [docs/modelo-de-datos.md](docs/modelo-de-datos.md).

## Puesta en marcha
**Requisitos:** Node ≥ 22.18, npm y Docker (solo para el PostgreSQL local).

```bash
cp .env.example .env        # edita contraseñas y secretos
npm install
npm run db:up               # PostgreSQL en Docker (127.0.0.1:5432)
npm run db:migrate          # aplica migraciones y genera el cliente Prisma
npm run db:seed             # datos iniciales (solo en una base vacía)
npm run user:create         # crea TU usuario (usuario y contraseña de al menos 12 caracteres)
npm run start:dev           # http://localhost:3000
```

En desarrollo, la documentación interactiva queda en `http://localhost:3000/docs` y el esquema en `/openapi.json`. **En producción no existen.**

<p align="center">
  <img src="docs/img/swagger.png" alt="Documentación interactiva de la API (Swagger)" width="800">
</p>

> Para ver la web junto con la API, usa el repositorio [finanzas-web](https://github.com/Jheremy-Conca/-App-personal-finanzas-frontend).

## Variables de entorno
Se copian de `.env.example` a `.env`, que **no se sube a Git**.

| Variable | Para qué sirve |
|---|---|
| `DATABASE_URL` | Conexión a PostgreSQL |
| `DATABASE_URL_TEST` | Base solo para pruebas (su nombre debe terminar en `_test`; se vacía en cada corrida) |
| `PORT` | Puerto de la API (3000 por defecto) |
| `WEB_ORIGIN` | Origen de la web: CORS con credenciales y comprobación de `Origin` |
| `NODE_ENV` | `development` o `production` |
| `SESSION_DAYS` | Días que dura la sesión (30 por defecto) |
| `TRUST_PROXY` | Número de proxies delante de la API, para ver la IP real en el límite de login |
| `WEB_DIST_DIR` | Opcional: carpeta con la web compilada para servirla desde la misma API |
| `POSTGRES_USER` · `POSTGRES_PASSWORD` · `POSTGRES_DB` · `POSTGRES_PORT` | Solo para el PostgreSQL local en Docker |

## Comandos
| Comando | Qué hace |
|---|---|
| `npm run start:dev` | Arranca la API con recarga |
| `npm run build` · `npm run start:prod` | Compila a `dist/` y la ejecuta |
| `npm run lint` | oxlint (con tipos) |
| `npm run typecheck` | TypeScript sin emitir |
| `npm test` | Pruebas unitarias |
| `npm run test:e2e` | Pruebas de integración (usan `finanzas_test`, nunca la base real) |
| `npm run db:up` · `db:down` | Levanta o apaga el PostgreSQL de Docker |
| `npm run db:migrate` | Crea y aplica migraciones (desarrollo) |
| `npm run db:deploy` | Aplica migraciones ya existentes (producción) |
| `npm run db:seed` | Carga los datos iniciales |
| `npm run user:create` | Crea el usuario |
| `npm run openapi:export` | Regenera `openapi.json` (de él sale el cliente del frontend) |

## Endpoints
Todos exigen sesión, salvo `GET /health` y `POST /auth/login`. La referencia completa está en `/docs` (desarrollo).

| Ruta | Para qué |
|---|---|
| `POST /auth/login` · `GET /auth/me` · `POST /auth/logout` | Sesión |
| `GET /funds` | Fondos con saldo calculado y metas (% de avance y fecha estimada) |
| `GET/POST /categories` · `PATCH/DELETE /categories/:id` | Listar, agregar, renombrar y ocultar categorías (ocultar no borra: el historial se conserva) |
| `POST/GET/PATCH/DELETE /movements` | Registrar, buscar y filtrar (paginado), editar y eliminar |
| `GET /summary` | Datos de la pantalla de inicio |
| `GET /plans` · `GET /plans/:mes` · `POST /plans/:mes/confirm` | Plan mensual: lista, detalle planeado vs real y confirmación del día de pago (todo o nada; `409` si falta dinero) |
| `GET /reports/spending-by-category` | Gastos por categoría, con porcentaje |
| `GET /reports/savings-evolution` | Saldo de cierre de cada mes por fondo de ahorro y total |
| `GET /export/json` · `GET /export/csv/:dataset` | Respaldo completo y CSV (UTF-8 con BOM, protegido contra fórmulas de Excel) |
| `POST /import/json` | Restaura desde el JSON exportado: valida todo y **reemplaza los datos financieros** en una sola transacción; no toca usuario ni sesiones |
| `GET /loan` · `PATCH /loan` · `PATCH /loan/interest` | Préstamo: deuda, pagos, fecha estimada de término; corregir nombre, fecha o deuda actual; interés |
| `GET/POST /receivables` · `PATCH/DELETE /receivables/:id` · `POST /receivables/:id/payments` · `DELETE /receivables/:id/payments/:paymentId` | Me deben: a quién le prestaste, pagos que te hacen y lo que falta cobrar (lista aparte, no mueve fondos) |

Al confirmar un mes, el plan original se conserva y los ajustes se guardan aparte (`confirmedCents`). Cada movimiento queda vinculado a su línea y a su plan, por eso «Plan vs Real» sigue siendo correcto aunque se edite un movimiento.

## Reglas del dinero
1. El dinero se guarda como **enteros en céntimos**, nunca como decimales (S/ 12.50 = `1250`).
2. Los saldos **se calculan** desde los movimientos; no se editan a mano. Para corregir uno se registra un **ajuste** con su motivo.
3. Toda operación que mueva dinero entre fondos va en una **transacción** de base de datos.
4. Mover dinero a un fondo es una **transferencia**, no un gasto.
5. Pagar el préstamo baja la deuda **y** el dinero disponible.
6. La propia base de datos rechaza movimientos inválidos (monto ≤ 0, forma incorrecta según el tipo) con reglas `CHECK`.

## Seguridad
- Contraseña con **Argon2id** (mínimo 12 caracteres) y un solo usuario.
- Sesión en cookie **httpOnly**, **SameSite=Strict** y **Secure** en producción (`__Host-sid`). En la base solo se guarda el *hash* del token.
- **CSRF:** toda petición que cambia datos exige la cabecera `X-CSRF-Token` (se entrega en el login) y, si el navegador manda `Origin`, debe coincidir con `WEB_ORIGIN`.
- **Límite de intentos** de login: 5 fallos por IP cada 15 minutos (30 en total).
- Cabeceras de seguridad con Helmet y validación estricta de entradas (los campos desconocidos se rechazan).
- Sin secretos en Git (`.env` está ignorado). Sin conexión a bancos ni datos de tarjetas.

Revisión completa, hallazgos y límites conocidos: [docs/seguridad-y-publicacion.md](docs/seguridad-y-publicacion.md).

## Pruebas
```bash
npm test          # 31 pruebas unitarias
npm run test:e2e  # 80 pruebas de integración contra una base real de pruebas
```
Entre las de integración está la **comprobación de cierre 2027** (`test/plan-2027.e2e-spec.ts`): confirma los 12 meses del plan, hace las compras y verifica que al final haya emergencia 3200, meta grande 2417, estudios 651 y deuda 0.

## Publicación
La app está pensada para publicarse **gratis o a bajo costo**, sin contratar nada de forma obligatoria:

| Pieza | Opción usada | Nota |
|---|---|---|
| Servidor (API + web) | Render (Web Service gratis) | Se duerme tras 15 min sin visitas; el primer acceso tarda cerca de 1 minuto |
| Base de datos | Supabase (PostgreSQL gratis) | El proyecto se pausa si pasa mucho tiempo sin uso |

Guía paso a paso: [docs/publicar-un-solo-origen.md](docs/publicar-un-solo-origen.md). La carpeta `web/` contiene la web compilada que sirve la API; se regenera desde el repositorio del frontend (`NUXT_PUBLIC_API_BASE= npm run generate`). El plan gratis **no hace copias de seguridad automáticas**: usa el respaldo JSON de la app con regularidad.

## Estructura del proyecto
```text
src/
├─ auth/         login, sesión, CSRF y límite de intentos
├─ funds/        fondos, saldos y metas
├─ movements/    movimientos y sus reglas
├─ categories/   categorías
├─ receivables/  me deben (préstamos a otras personas)
├─ plans/        plan mensual y día de pago
├─ loans/        préstamo e interés
├─ reports/      reportes
├─ backup/       exportar e importar
├─ summary/      datos de la pantalla de inicio
├─ seed/         datos iniciales
├─ web/          entrega de la web compilada (un solo origen)
└─ cli/          comandos: crear usuario, seed, exportar OpenAPI
prisma/          esquema y migraciones
test/            pruebas de integración
docs/            documentación
web/             web compilada (la genera el repositorio del frontend)
```

## Documentación
- [Modelo de datos](docs/modelo-de-datos.md)
- [Seguridad y opciones de publicación](docs/seguridad-y-publicacion.md)
- [Publicar en un solo origen (Render + Supabase)](docs/publicar-un-solo-origen.md)

## Nota sobre los datos de ejemplo
El comando `npm run db:seed` carga mis datos iniciales (saldos, metas y el plan de 2027). Son de ejemplo para este proyecto: cambia `src/seed/seed.ts` con tus propias cifras antes de usarlo para ti.

Código abierto bajo la licencia [MIT](LICENSE). Es un proyecto personal: no incluye datos reales, claves ni contraseñas.
