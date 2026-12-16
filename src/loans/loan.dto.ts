export class LoanPaymentDto {
  id!: string;
  occurredOn!: string;
  amountCents!: number;
  note!: string | null;
}

export class LoanDto {
  id!: string;
  name!: string;
  principalCents!: number;
  /** Interés mensual en puntos básicos (100 = 1 %). */
  monthlyInterestBps!: number;
  startedOn!: string;
  paidCents!: number;
  debtCents!: number;
  progressPercent!: number;
  /** Mes estimado en que se termina de pagar (YYYY-MM). */
  estimatedPayoffMonth!: string | null;
  payments!: LoanPaymentDto[];
}
