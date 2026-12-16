# Modelo de datos

Fuente: `prisma/schema.prisma` + migraciones (con reglas CHECK en SQL).

## Principios
1. **Dinero en céntimos enteros** (`amountCents`). S/ 12.50 = `1250`.
2. **No hay columna de saldo.** Saldo de un fondo = Σ entradas − Σ salidas de sus movimientos.
3. **Un movimiento = un hecho.** Para mover dinero entre fondos, un solo `TRANSFER` (nunca un gasto + un ingreso).
4. Toda operación con varios movimientos (confirmar un plan, pagar el préstamo) va en una **transacción**.
5. La base de datos misma rechaza movimientos inválidos (monto ≤ 0, forma incorrecta por tipo).

## Cómo afecta cada movimiento
| Tipo | Origen | Destino | Efecto |
|---|---|---|---|
| `OPENING` | – | fondo | Saldo inicial (no es ingreso en reportes) |
| `INCOME` | – | fondo | Entra dinero de afuera (sueldo, gratificación) |
| `EXPENSE` | fondo | – | Gasto real; lleva categoría |
| `TRANSFER` | fondo | fondo | Reparto/ahorro. **No es gasto** |
| `LOAN_PAYMENT` | fondo | – | Baja el fondo **y** la deuda |
| `ADJUSTMENT` | uno de los dos | | Corrección explícita con nota |

Deuda = `principalCents` − Σ `LOAN_PAYMENT` (sin interés, 0 por defecto; ver preguntas abiertas).

## Tablas
- **User / Session**: un solo usuario. La sesión guarda solo el *hash* del token de la cookie.
- **Fund**: `AVAILABLE`, `PERSONAL`, `SAVINGS`, `CTS` (la CTS no cuenta como disponible).
- **Goal**: objetivos de monto sobre un fondo, en secuencia (emergencia 2500 → 3100).
- **Movement**, **Category**, **Loan**.
- **MonthlyPlan / PlanLine**: plan de cada mes; líneas del `SALARY` y de la `GRATIFICATION`. Al confirmar el día de pago se generan los movimientos.

## Flujo del día de pago (propuesto)
1. `INCOME` sueldo → fondo *Disponible*.
2. Por cada línea: `EXPENSE` (gasto fijo) · `TRANSFER` (a un fondo) · `LOAN_PAYMENT` (cuota), todos desde *Disponible*.
3. "Gastos personales" es un fondo: lo que queda ahí es lo que puedes gastar.
4. Sobra/falta = sueldo − Σ líneas; si falta, no deja confirmar sin ajustar.

## Reglas que el servidor hace cumplir (Fase 2)
- Ningún fondo puede quedar en **negativo**: gastar, transferir, editar o borrar que lo cause da 409 y no guarda nada.
- No se puede pagar **más de lo que se debe** del préstamo.
- Los fondos tocados se bloquean durante la operación para que dos operaciones no se pisen.
- Confirmar un plan es **todo o nada**; si el reparto pasa del sueldo (o gratificación), no confirma y dice cuánto falta. Si sobra, queda en *Disponible*.
- Interés del préstamo (opcional, `monthlyInterestBps`): se suma el día 1 de cada mes sobre lo que se debe. Con 0 (por defecto) no hay interés.
