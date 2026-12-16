import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, Matches } from 'class-validator';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_MONTH = /^\d{4}-\d{2}$/;

export class SpendingQuery {
  @ApiProperty({ example: '2027-01-01' }) @Matches(ISO_DATE) from!: string;
  @ApiProperty({ example: '2027-01-31', description: 'Incluido' })
  @Matches(ISO_DATE)
  to!: string;
}

export class SavingsQuery {
  @ApiPropertyOptional({
    example: '2026-12',
    description: 'Por defecto: el primer mes con movimientos de ahorro',
  })
  @IsOptional()
  @Matches(ISO_MONTH)
  from?: string;
  @ApiPropertyOptional({
    example: '2027-12',
    description: 'Por defecto: el mes actual (Lima)',
  })
  @IsOptional()
  @Matches(ISO_MONTH)
  to?: string;
}

export class CategorySpendingDto {
  categoryId!: string;
  name!: string;
  totalCents!: number;
  /** % del total gastado en el periodo (redondeado). */
  percent!: number;
}

export class SpendingReportDto {
  from!: string;
  to!: string;
  /** Solo gastos reales. Las transferencias a fondos y los pagos del préstamo no son gastos. */
  totalCents!: number;
  items!: CategorySpendingDto[];
}

export class SavingsSeriesDto {
  fundId!: string;
  name!: string;
  /** Saldo al cierre de cada mes, en el mismo orden que `months`. */
  balancesCents!: number[];
}

export class SavingsReportDto {
  /** YYYY-MM */
  months!: string[];
  /** Suma de todos los fondos de ahorro al cierre de cada mes. */
  totalCents!: number[];
  funds!: SavingsSeriesDto[];
}
