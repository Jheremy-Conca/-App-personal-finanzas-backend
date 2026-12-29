import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { MAX_AMOUNT_CENTS } from '../common/money.js';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export class ReceivablePaymentDto {
  id!: string;
  paidOn!: string;
  amountCents!: number;
  note!: string | null;
}

export class ReceivableDto {
  id!: string;
  personName!: string;
  /** Lo que se prestó, en céntimos. */
  amountCents!: number;
  lentOn!: string;
  note!: string | null;
  /** Lo que ya devolvió. */
  paidCents!: number;
  /** Lo que todavía debe. */
  pendingCents!: number;
  settled!: boolean;
  payments!: ReceivablePaymentDto[];
}

export class ReceivablesDto {
  /** Suma de lo que todavía te deben entre todas las personas. */
  totalPendingCents!: number;
  items!: ReceivableDto[];
}

export class CreateReceivableDto {
  @ApiProperty({ example: 'Carlos', description: 'A quién le prestaste' })
  @IsString()
  @MinLength(1, { message: 'Escribe el nombre de la persona' })
  @MaxLength(60, { message: 'El nombre puede tener hasta 60 letras' })
  personName!: string;
  @ApiProperty({ description: 'Céntimos enteros (S/ 50 = 5000)', minimum: 1 })
  @IsInt()
  @Min(1)
  @Max(MAX_AMOUNT_CENTS)
  amountCents!: number;
  @ApiProperty({ example: '2026-12-20' })
  @Matches(ISO_DATE, { message: 'lentOn debe ser YYYY-MM-DD' })
  lentOn!: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}

export class UpdateReceivableDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(1, { message: 'Escribe el nombre de la persona' })
  @MaxLength(60, { message: 'El nombre puede tener hasta 60 letras' })
  personName?: string;
  @ApiPropertyOptional({ minimum: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_AMOUNT_CENTS)
  amountCents?: number;
  @ApiPropertyOptional()
  @IsOptional()
  @Matches(ISO_DATE, { message: 'lentOn debe ser YYYY-MM-DD' })
  lentOn?: string;
  @ApiPropertyOptional({ description: 'Vacío borra la nota' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}

export class CreateReceivablePaymentDto {
  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  @Max(MAX_AMOUNT_CENTS)
  amountCents!: number;
  @ApiProperty({ example: '2026-12-28' })
  @Matches(ISO_DATE, { message: 'paidOn debe ser YYYY-MM-DD' })
  paidOn!: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}
