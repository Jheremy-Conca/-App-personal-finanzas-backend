import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CategoryDto } from '../funds/funds.dto.js';
import { PrismaService } from '../prisma/prisma.service.js';

@ApiTags('categories')
@Controller('categories')
export class CategoriesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiOperation({ operationId: 'listCategories' })
  @ApiOkResponse({ type: [CategoryDto] })
  async list(): Promise<CategoryDto[]> {
    const rows = await this.prisma.category.findMany({
      where: { archived: false },
      orderBy: { sortOrder: 'asc' },
    });
    return rows.map((c) => ({ id: c.id, name: c.name }));
  }
}
