import { Body, Controller, Get, Patch } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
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
import { LoanDto } from './loan.dto.js';
import { LoansService } from './loans.service.js';

export class UpdateLoanInterestDto {
  @ApiProperty({
    description:
      'Interés mensual en puntos básicos (100 = 1 %). 0 = sin interés.',
    minimum: 0,
    maximum: 10000,
  })
  @IsInt()
  @Min(0)
  @Max(10_000)
  monthlyInterestBps!: number;
}

export class UpdateLoanDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(1, { message: 'Escribe un nombre para el préstamo' })
  @MaxLength(60)
  name?: string;
  @ApiPropertyOptional({ example: '2026-12-16' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'startedOn debe ser YYYY-MM-DD' })
  startedOn?: string;
  @ApiPropertyOptional({
    description:
      'Deuda que quieres ver hoy, en céntimos. La app ajusta el monto original; los pagos no se tocan.',
    minimum: 0,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000_000)
  currentDebtCents?: number;
}

@ApiTags('loan')
@Controller('loan')
export class LoansController {
  constructor(private readonly loans: LoansService) {}

  @Get()
  @ApiOperation({
    operationId: 'getLoan',
    summary: 'Préstamo: pagos, deuda y fecha estimada de término',
  })
  @ApiOkResponse({ type: LoanDto })
  get(): Promise<LoanDto> {
    return this.loans.getSummary();
  }

  @Patch()
  @ApiOperation({
    operationId: 'updateLoan',
    summary: 'Corregir el préstamo: nombre, fecha de inicio o deuda actual',
  })
  @ApiOkResponse({ type: LoanDto })
  update(@Body() dto: UpdateLoanDto): Promise<LoanDto> {
    return this.loans.update(dto);
  }

  @Patch('interest')
  @ApiOperation({
    operationId: 'updateLoanInterest',
    summary: 'Cambiar el interés mensual (0 por defecto)',
  })
  @ApiOkResponse({ type: LoanDto })
  setInterest(@Body() dto: UpdateLoanInterestDto): Promise<LoanDto> {
    return this.loans.setInterest(dto.monthlyInterestBps);
  }
}
