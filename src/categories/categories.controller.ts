import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../prisma/prisma.service.js';

@ApiTags('categories')
@Controller('categories')
export class CategoriesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiOperation({ operationId: 'listCategories' })
  async list() {
    const rows = await this.prisma.category.findMany({
      where: { archived: false },
      orderBy: { sortOrder: 'asc' },
    });
    return rows.map((c) => ({ id: c.id, name: c.name }));
  }
}
