export class GoalDto {
  id!: string;
  name!: string;
  targetCents!: number;
  achievedOn!: string | null;
  /** La meta que se está persiguiendo ahora en ese fondo. */
  active!: boolean;
  percent!: number;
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
