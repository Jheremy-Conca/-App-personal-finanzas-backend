import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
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
  list() {
    return this.funds.list();
  }
}
