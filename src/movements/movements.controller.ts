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
import {
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  CreateMovementDto,
  ListMovementsQuery,
  MovementDto,
  MovementListDto,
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
  @ApiCreatedResponse({ type: MovementDto })
  create(@Body() dto: CreateMovementDto): Promise<MovementDto> {
    return this.movements.create(dto);
  }

  @Get()
  @ApiOperation({
    operationId: 'listMovements',
    summary: 'Buscar y filtrar movimientos',
  })
  @ApiOkResponse({ type: MovementListDto })
  list(@Query() query: ListMovementsQuery): Promise<MovementListDto> {
    return this.movements.list(query);
  }

  @Get(':id')
  @ApiOperation({ operationId: 'getMovement' })
  @ApiOkResponse({ type: MovementDto })
  get(@Param('id', ParseUUIDPipe) id: string): Promise<MovementDto> {
    return this.movements.get(id);
  }

  @Patch(':id')
  @ApiOperation({
    operationId: 'updateMovement',
    summary: 'Editar (el tipo no cambia)',
  })
  @ApiOkResponse({ type: MovementDto })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateMovementDto,
  ): Promise<MovementDto> {
    return this.movements.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'deleteMovement',
    summary: 'Eliminar (la app pide confirmación antes)',
  })
  @ApiNoContentResponse()
  async remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.movements.remove(id);
  }
}
