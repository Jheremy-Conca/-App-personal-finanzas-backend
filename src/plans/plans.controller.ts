import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  ConfirmPlanDto,
  ConfirmPlanResultDto,
  PlanDetailDto,
  PlanSummaryDto,
} from './plans.dto.js';
import { PlansService } from './plans.service.js';

@ApiTags('plans')
@Controller('plans')
export class PlansController {
  constructor(private readonly plans: PlansService) {}

  @Get()
  @ApiOperation({
    operationId: 'listPlans',
    summary: 'Meses del plan con su estado',
  })
  @ApiOkResponse({ type: [PlanSummaryDto] })
  list(): Promise<PlanSummaryDto[]> {
    return this.plans.list();
  }

  @Get(':month')
  @ApiOperation({
    operationId: 'getPlan',
    summary: 'Un mes: lo planeado frente a lo real (month = YYYY-MM)',
  })
  @ApiOkResponse({ type: PlanDetailDto })
  detail(@Param('month') month: string): Promise<PlanDetailDto> {
    return this.plans.detail(month);
  }

  @Post(':month/confirm')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'confirmPlan',
    summary:
      'Día de pago: confirma el reparto del mes (todo o nada). 409 si falta dinero.',
  })
  @ApiOkResponse({ type: ConfirmPlanResultDto })
  confirm(
    @Param('month') month: string,
    @Body() dto: ConfirmPlanDto,
  ): Promise<ConfirmPlanResultDto> {
    return this.plans.confirm(month, dto);
  }
}
