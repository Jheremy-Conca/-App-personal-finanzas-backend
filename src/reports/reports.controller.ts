import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  SavingsQuery,
  SavingsReportDto,
  SpendingQuery,
  SpendingReportDto,
} from './reports.dto.js';
import { ReportsService } from './reports.service.js';

@ApiTags('reports')
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('spending-by-category')
  @ApiOperation({
    operationId: 'getSpendingByCategory',
    summary: 'Gastos por categoría en un rango de fechas',
  })
  @ApiOkResponse({ type: SpendingReportDto })
  spending(@Query() q: SpendingQuery): Promise<SpendingReportDto> {
    return this.reports.spendingByCategory(q.from, q.to);
  }

  @Get('savings-evolution')
  @ApiOperation({
    operationId: 'getSavingsEvolution',
    summary: 'Evolución del ahorro: saldo al cierre de cada mes',
  })
  @ApiOkResponse({ type: SavingsReportDto })
  savings(@Query() q: SavingsQuery): Promise<SavingsReportDto> {
    return this.reports.savingsEvolution(q.from, q.to);
  }
}
