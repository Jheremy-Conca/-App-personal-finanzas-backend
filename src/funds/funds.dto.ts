export class GoalDto {
  id!: string;
  name!: string;
  targetCents!: number;
  achievedOn!: string | null;
  /** La meta que se está persiguiendo ahora en ese fondo. */
  active!: boolean;
  percent!: number;
  /** Ya alcanzada con el saldo actual. */
  reached!: boolean;
  /** Mes estimado (YYYY-MM) en que se alcanza según los aportes del plan; null si no hay plan que alcance. */
  estimatedMonth!: string | null;
}

export class FundDto {
  id!: string;
  name!: string;
  kind!: 'AVAILABLE' | 'PERSONAL' | 'SAVINGS' | 'CTS';
  /** Calculado desde los movimientos (céntimos). */
  balanceCents!: number;
  goals!: GoalDto[];
}

export class CategoryDto {
  id!: string;
  name!: string;
}
