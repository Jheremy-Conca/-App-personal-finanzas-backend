import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CategoryDto } from '../funds/funds.dto.js';

const clean = (name: string): string => name.trim().replace(/\s+/g, ' ');

@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(): Promise<CategoryDto[]> {
    const rows = await this.prisma.category.findMany({
      where: { archived: false },
      orderBy: { sortOrder: 'asc' },
    });
    return rows.map((c) => ({ id: c.id, name: c.name }));
  }

  /** Busca por nombre sin distinguir mayúsculas (la base solo evita duplicados exactos). */
  private findByName(name: string) {
    return this.prisma.category.findFirst({
      where: { name: { equals: name, mode: 'insensitive' } },
    });
  }

  async create(rawName: string): Promise<CategoryDto> {
    const name = clean(rawName);
    if (!name)
      throw new BadRequestException('Escribe un nombre para la categoría');
    const same = await this.findByName(name);
    if (same && !same.archived)
      throw new ConflictException(`Ya existe la categoría "${same.name}"`);
    const last = await this.prisma.category.aggregate({
      _max: { sortOrder: true },
    });
    const sortOrder = (last._max.sortOrder ?? 0) + 1;
    // Si estaba oculta con ese nombre, se vuelve a mostrar (conserva su historial).
    const row = same
      ? await this.prisma.category.update({
          where: { id: same.id },
          data: { archived: false, name, sortOrder },
        })
      : await this.prisma.category.create({ data: { name, sortOrder } });
    return { id: row.id, name: row.name };
  }

  async rename(id: string, rawName: string): Promise<CategoryDto> {
    const name = clean(rawName);
    if (!name)
      throw new BadRequestException('Escribe un nombre para la categoría');
    const current = await this.prisma.category.findFirst({
      where: { id, archived: false },
    });
    if (!current) throw new NotFoundException('No se encontró la categoría');
    const same = await this.findByName(name);
    if (same && same.id !== id)
      throw new ConflictException(`Ya existe la categoría "${same.name}"`);
    const row = await this.prisma.category.update({
      where: { id },
      data: { name },
    });
    return { id: row.id, name: row.name };
  }

  async hide(id: string): Promise<void> {
    const current = await this.prisma.category.findFirst({
      where: { id, archived: false },
    });
    if (!current) throw new NotFoundException('No se encontró la categoría');
    await this.prisma.category.update({
      where: { id },
      data: { archived: true },
    });
  }
}
