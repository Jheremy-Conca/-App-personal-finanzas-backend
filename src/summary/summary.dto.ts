export class SpendableDto {
  /** Lo que puedes gastar lo que queda del mes: "Gastos personales" + "Disponible" (céntimos). */
  monthCents!: number;
  /** Lo que queda del mes repartido entre las semanas (lunes a domingo) que faltan. */
  weekCents!: number;
  weeksLeft!: number;
  personalCents!: number;
  availableCents!: number;
}

export class GoalProgressDto {
  fundId!: string;
  fundName!: string;
  goalName!: string;
  targetCents!: number;
  balanceCents!: number;
  percent!: number;
}

export class LoanBriefDto {
  debtCents!: number;
  principalCents!: number;
  progressPercent!: number;
  estimatedPayoffMonth!: string | null;
}

export class NextStepDto {
  kind!: 'CONFIRM_PLAN' | 'NONE';
  /** Mes del plan a confirmar (YYYY-MM), si aplica. */
  month!: string | null;
  expectedSalaryCents!: number | null;
}

export class SummaryDto {
  today!: string;
  month!: string;
  spendable!: SpendableDto;
  goals!: GoalProgressDto[];
  loan!: LoanBriefDto | null;
  nextStep!: NextStepDto;
}
