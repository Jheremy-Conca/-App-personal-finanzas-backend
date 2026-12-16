import { Body, Controller, Get, Patch } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
  ApiTags,
} from '@nestjs/swagger';
import { IsInt, Max, Min } from 'class-validator';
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
