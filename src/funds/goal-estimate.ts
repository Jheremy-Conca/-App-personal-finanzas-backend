export interface GoalInput {
  id: string;
  targetCents: number;
}
export interface GoalEstimate {
  /** Ya alcanzada con el saldo de hoy. */
  reached: boolean;
  /** Mes estimado ('YYYY-MM') en que se alcanza con los aportes planeados; null si no se puede estimar. */
  month: string | null;
}

/**
 * Estima cuándo se alcanza cada meta de un fondo: saldo de hoy + aportes planeados mes a mes.
 * `inflows`: aportes planeados del fondo por mes ('YYYY-MM' → céntimos). No descuenta compras futuras.
 */
export function estimateGoals(
  balanceCents: number,
  goals: GoalInput[],
  inflows: Map<string, number>,
): Map<string, GoalEstimate> {
  const months = [...inflows.keys()].sort();
  const result = new Map<string, GoalEstimate>();
  for (const goal of goals) {
    if (balanceCents >= goal.targetCents) {
      result.set(goal.id, { reached: true, month: null });
      continue;
    }
    let total = balanceCents;
    let found: string | null = null;
    for (const month of months) {
      total += inflows.get(month) ?? 0;
      if (total >= goal.targetCents) {
        found = month;
        break;
      }
    }
    result.set(goal.id, { reached: false, month: found });
  }
  return result;
}
