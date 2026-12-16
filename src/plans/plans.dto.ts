import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsInt,
  IsOptional,
  IsUUID,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { MAX_AMOUNT_CENTS } from '../common/money.js';

export class PlanSummaryDto {
  /** YYYY-MM */
  month!: string;
  status!: 'DRAFT' | 'CONFIRMED';
  salaryCents!: number;
  gratificationCents!: number;
  /** Suma de todas las líneas del plan. */
  plannedCents!: number;
}

export class PlanLineDto {
  id!: string;
  source!: 'SALARY' | 'GRATIFICATION';
  kind!: 'FIXED_EXPENSE' | 'FUND_TRANSFER' | 'LOAN_PAYMENT';
  label!: string;
  amountCents!: number;
  fundName!: string | null;
  categoryName!: string | null;
  /** Lo realmente registrado para esta línea (editable en Movimientos). Null si el mes aún no se confirma. */
  realCents!: number | null;
}

export class IncomeComparisonDto {
  plannedCents!: number;
  /** Ingresos registrados en el mes; null si el mes aún no se confirma. */
  realCents!: number | null;
}

export class PersonalSpendingDto {
  /** Dinero asignado a "Gastos personales" este mes según el plan. */
  budgetCents!: number;
  /** Gastos registrados ese mes desde "Gastos personales". */
  spentCents!: number;
}

export class PlanDetailDto {
  month!: string;
  status!: 'DRAFT' | 'CONFIRMED';
  confirmedAt!: string | null;
  salaryCents!: number;
  gratificationCents!: number;
  plannedCents!: number;
  /** Ingresos − reparto. Positivo = sobra; negativo = falta. */
  differenceCents!: number;
  income!: IncomeComparisonDto;
  personalSpending!: PersonalSpendingDto;
  lines!: PlanLineDto[];
}

export class LineAdjustmentDto {
  @ApiProperty() @IsUUID() id!: string;
  @ApiProperty({
    description: 'Nuevo monto en céntimos. 0 = quitar la línea este mes.',
    minimum: 0,
  })
  @IsInt()
  @Min(0)
  @Max(MAX_AMOUNT_CENTS)
  amountCents!: number;
}

export class ConfirmPlanDto {
  @ApiPropertyOptional({
    description: 'Día de cobro (YYYY-MM-DD). Por defecto, hoy en Lima.',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  payDate?: string;
  @ApiPropertyOptional({ description: 'Sueldo real, si no es el esperado' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_AMOUNT_CENTS)
  salaryCents?: number;
  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_AMOUNT_CENTS)
  gratificationCents?: number;
  @ApiPropertyOptional({
    type: [LineAdjustmentDto],
    description: 'Ajustes a los montos propuestos',
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => LineAdjustmentDto)
  lines?: LineAdjustmentDto[];
}

export class ConfirmPlanResultDto {
  month!: string;
  movementsCreated!: number;
  /** Dinero que sobró y quedó en "Disponible". */
  surplusCents!: number;
}
