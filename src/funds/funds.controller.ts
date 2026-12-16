import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { FundDto } from './funds.dto.js';
import { FundsService } from './funds.service.js';

@ApiTags('funds')
@Controller('funds')
export class FundsController {
  constructor(private readonly funds: FundsService) {}

  @Get()
  @ApiOperation({
    operationId: 'listFunds',
    summary: 'Fondos con saldo (calculado) y metas',
  })
  @ApiOkResponse({ type: [FundDto] })
  list(): Promise<FundDto[]> {
    return this.funds.list();
  }
}
