import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  CreateReceivableDto,
  CreateReceivablePaymentDto,
  ReceivableDto,
  ReceivablesDto,
  UpdateReceivableDto,
} from './receivables.dto.js';
import { ReceivablesService } from './receivables.service.js';

@ApiTags('receivables')
@Controller('receivables')
export class ReceivablesController {
  constructor(private readonly receivables: ReceivablesService) {}

  @Get()
  @ApiOperation({
    operationId: 'listReceivables',
    summary: 'Me deben: lo que prestaste, lo que te devolvieron y lo que falta',
  })
  @ApiOkResponse({ type: ReceivablesDto })
  list(): Promise<ReceivablesDto> {
    return this.receivables.list();
  }

  @Post()
  @ApiOperation({
    operationId: 'createReceivable',
    summary: 'Anotar a quién le prestaste (no mueve tus fondos)',
  })
  @ApiCreatedResponse({ type: ReceivableDto })
  create(@Body() dto: CreateReceivableDto): Promise<ReceivableDto> {
    return this.receivables.create(dto);
  }

  @Patch(':id')
  @ApiOperation({
    operationId: 'updateReceivable',
    summary: 'Corregir nombre, monto, fecha o nota',
  })
  @ApiOkResponse({ type: ReceivableDto })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateReceivableDto,
  ): Promise<ReceivableDto> {
    return this.receivables.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'deleteReceivable',
    summary: 'Borrar un préstamo anotado por error (con sus pagos)',
  })
  @ApiNoContentResponse()
  remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.receivables.remove(id);
  }

  @Post(':id/payments')
  @ApiOperation({
    operationId: 'addReceivablePayment',
    summary: 'Anotar un pago que te hizo la persona',
  })
  @ApiCreatedResponse({ type: ReceivableDto })
  addPayment(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateReceivablePaymentDto,
  ): Promise<ReceivableDto> {
    return this.receivables.addPayment(id, dto);
  }

  @Delete(':id/payments/:paymentId')
  @ApiOperation({
    operationId: 'deleteReceivablePayment',
    summary: 'Quitar un pago anotado por error',
  })
  @ApiOkResponse({ type: ReceivableDto })
  removePayment(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('paymentId', ParseUUIDPipe) paymentId: string,
  ): Promise<ReceivableDto> {
    return this.receivables.removePayment(id, paymentId);
  }
}
