import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { MAX_AMOUNT_CENTS } from '../common/money.js';

export const MOVEMENT_TYPES = [
  'OPENING',
  'INCOME',
  'EXPENSE',
  'TRANSFER',
  'LOAN_PAYMENT',
  'ADJUSTMENT',
] as const;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export class CreateMovementDto {
  @ApiProperty({ enum: MOVEMENT_TYPES })
  @IsEnum(MOVEMENT_TYPES)
  type!: (typeof MOVEMENT_TYPES)[number];
  @ApiProperty({ example: '2026-12-16' })
  @Matches(ISO_DATE, { message: 'occurredOn debe ser YYYY-MM-DD' })
  occurredOn!: string;
  @ApiProperty({
    description: 'Céntimos enteros (S/ 12.50 = 1250)',
    minimum: 1,
  })
  @IsInt()
  @Min(1)
  @Max(MAX_AMOUNT_CENTS)
  amountCents!: number;
  @ApiPropertyOptional() @IsOptional() @IsUUID() fromFundId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() toFundId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() categoryId?: string;
  @ApiPropertyOptional({
    description: 'Solo pagos del préstamo; si falta se usa el único préstamo',
  })
  @IsOptional()
  @IsUUID()
  loanId?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}

/** El tipo no se puede cambiar: para eso se elimina y se crea otro. */
export class UpdateMovementDto {
  @ApiPropertyOptional() @IsOptional() @Matches(ISO_DATE) occurredOn?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_AMOUNT_CENTS)
  amountCents?: number;
  @ApiPropertyOptional() @IsOptional() @IsUUID() fromFundId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() toFundId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() categoryId?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}

export class ListMovementsQuery {
  @ApiPropertyOptional() @IsOptional() @Matches(ISO_DATE) from?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(ISO_DATE) to?: string;
  @ApiPropertyOptional({ enum: MOVEMENT_TYPES })
  @IsOptional()
  @IsEnum(MOVEMENT_TYPES)
  type?: (typeof MOVEMENT_TYPES)[number];
  @ApiPropertyOptional({
    description: 'Movimientos que entran o salen de este fondo',
  })
  @IsOptional()
  @IsUUID()
  fundId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() categoryId?: string;
  @ApiPropertyOptional({ description: 'Texto dentro de la nota' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;
  @ApiPropertyOptional({ default: 50, maximum: 200 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;
}

export class FundRefDto {
  id!: string;
  name!: string;
}

export class MovementDto {
  id!: string;
  type!: (typeof MOVEMENT_TYPES)[number];
  occurredOn!: string;
  amountCents!: number;
  fromFund!: FundRefDto | null;
  toFund!: FundRefDto | null;
  category!: FundRefDto | null;
  loanId!: string | null;
  note!: string | null;
  createdAt!: string;
}

export class MovementListDto {
  total!: number;
  page!: number;
  limit!: number;
  items!: MovementDto[];
}
