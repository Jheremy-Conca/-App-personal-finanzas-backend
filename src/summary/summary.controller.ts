import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SummaryDto } from './summary.dto.js';
import { SummaryService } from './summary.service.js';

@ApiTags('summary')
@Controller('summary')
export class SummaryController {
  constructor(private readonly summary: SummaryService) {}

  @Get()
  @ApiOperation({
    operationId: 'getSummary',
    summary:
      'Pantalla de inicio: cuánto puedo gastar, metas, deuda y próximo paso',
  })
  @ApiOkResponse({ type: SummaryDto })
  get(): Promise<SummaryDto> {
    return this.summary.get();
  }
}
