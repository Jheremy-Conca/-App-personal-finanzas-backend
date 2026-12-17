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
import { CategoryDto } from '../funds/funds.dto.js';
import { CategoriesService } from './categories.service.js';
import { CategoryNameDto } from './categories.dto.js';

@ApiTags('categories')
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Get()
  @ApiOperation({ operationId: 'listCategories' })
  @ApiOkResponse({ type: [CategoryDto] })
  list(): Promise<CategoryDto[]> {
    return this.categories.list();
  }

  @Post()
  @ApiOperation({
    operationId: 'createCategory',
    summary:
      'Agregar una categoría (si estaba oculta con ese nombre, se vuelve a mostrar)',
  })
  @ApiCreatedResponse({ type: CategoryDto })
  create(@Body() dto: CategoryNameDto): Promise<CategoryDto> {
    return this.categories.create(dto.name);
  }

  @Patch(':id')
  @ApiOperation({ operationId: 'renameCategory', summary: 'Cambiar el nombre' })
  @ApiOkResponse({ type: CategoryDto })
  rename(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CategoryNameDto,
  ): Promise<CategoryDto> {
    return this.categories.rename(id, dto.name);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'hideCategory',
    summary:
      'Ocultar (no se borra: los gastos y reportes anteriores la conservan)',
  })
  @ApiNoContentResponse()
  hide(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.categories.hide(id);
  }
}
