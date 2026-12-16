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
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CreateMovementDto,
  ListMovementsQuery,
  UpdateMovementDto,
} from './movements.dto.js';
import { MovementsService } from './movements.service.js';

@ApiTags('movements')
@Controller('movements')
export class MovementsController {
  constructor(private readonly movements: MovementsService) {}

  @Post()
  @ApiOperation({
    operationId: 'createMovement',
    summary:
      'Registrar ingreso, gasto, transferencia, pago de préstamo o ajuste',
  })
  create(@Body() dto: CreateMovementDto) {
    return this.movements.create(dto);
  }

  @Get()
  @ApiOperation({
    operationId: 'listMovements',
    summary: 'Buscar y filtrar movimientos',
  })
  list(@Query() query: ListMovementsQuery) {
    return this.movements.list(query);
  }

  @Get(':id')
  @ApiOperation({ operationId: 'getMovement' })
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.movements.get(id);
  }

  @Patch(':id')
  @ApiOperation({
    operationId: 'updateMovement',
    summary: 'Editar (el tipo no cambia)',
  })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateMovementDto,
  ) {
    return this.movements.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'deleteMovement',
    summary: 'Eliminar (la app pide confirmación antes)',
  })
  async remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.movements.remove(id);
  }
}
