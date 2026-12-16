export type MovementKind =
  'OPENING' | 'INCOME' | 'EXPENSE' | 'TRANSFER' | 'LOAN_PAYMENT' | 'ADJUSTMENT';

export interface MovementShape {
  type: MovementKind;
  fromFundId?: string | null;
  toFundId?: string | null;
  categoryId?: string | null;
  loanId?: string | null;
  note?: string | null;
}

/**
 * Reglas de forma de cada tipo de movimiento. Devuelve un mensaje en español si algo está mal.
 * (La base de datos repite estas reglas con CHECK como segunda red de seguridad.)
 */
export function shapeError(m: MovementShape): string | null {
  const from = !!m.fromFundId;
  const to = !!m.toFundId;
  switch (m.type) {
    case 'OPENING':
    case 'INCOME':
      if (!to || from)
        return 'Un ingreso o saldo inicial necesita solo el fondo de destino';
      break;
    case 'EXPENSE':
      if (!from || to) return 'Un gasto necesita solo el fondo de origen';
      if (!m.categoryId) return 'Un gasto necesita categoría';
      break;
    case 'TRANSFER':
      if (!from || !to)
        return 'Una transferencia necesita fondo de origen y de destino';
      if (m.fromFundId === m.toFundId)
        return 'El origen y el destino deben ser distintos';
      break;
    case 'LOAN_PAYMENT':
      if (!from || to)
        return 'Un pago del préstamo necesita solo el fondo de origen';
      break;
    case 'ADJUSTMENT':
      if (from === to)
        return 'Un ajuste necesita exactamente un fondo (origen para restar, destino para sumar)';
      if (!m.note?.trim())
        return 'Un ajuste necesita una nota que explique el motivo';
      break;
  }
  if (m.categoryId && m.type !== 'EXPENSE')
    return 'Solo los gastos llevan categoría';
  if (m.loanId && m.type !== 'LOAN_PAYMENT')
    return 'Solo los pagos del préstamo llevan préstamo';
  return null;
}
