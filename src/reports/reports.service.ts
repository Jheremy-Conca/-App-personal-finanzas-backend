import { BadRequestException, Injectable } from '@nestjs/common';
import {
  fromDbDate,
  isIsoDate,
  todayInLima,
  toDbDate,
} from '../common/dates.js';
import { addMonths } from '../loans/loan-math.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { SavingsReportDto, SpendingReportDto } from './reports.dto.js';

const MAX_MONTHS = 60;

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async spendingByCategory(
    from: string,
    to: string,
  ): Promise<SpendingReportDto> {
    if (!isIsoDate(from) || !isIsoDate(to) || from > to)
      throw new BadRequestException('Rango de fechas inválido');
    const [groups, categories] = await Promise.all([
      this.prisma.movement.groupBy({
        by: ['categoryId'],
        _sum: { amountCents: true },
        where: {
          type: 'EXPENSE',
          occurredOn: { gte: toDbDate(from), lte: toDbDate(to) },
        },
      }),
      this.prisma.category.findMany(),
    ]);
    const names = new Map(categories.map((c) => [c.id, c.name]));
    const rows = groups
      .map((g) => ({
        categoryId: g.categoryId!,
        totalCents: g._sum.amountCents ?? 0,
      }))
      .sort((a, b) => b.totalCents - a.totalCents);
    const totalCents = rows.reduce((s, r) => s + r.totalCents, 0);
    return {
      from,
      to,
      totalCents,
      items: rows.map((r) => ({
        categoryId: r.categoryId,
        name: names.get(r.categoryId) ?? 'Sin categoría',
        totalCents: r.totalCents,
        percent:
          totalCents === 0 ? 0 : Math.round((r.totalCents * 100) / totalCents),
      })),
    };
  }

  /** Saldo de los fondos de ahorro al cierre de cada mes, reconstruido desde los movimientos. */
  async savingsEvolution(
    fromMonth?: string,
    toMonth?: string,
  ): Promise<SavingsReportDto> {
    const funds = await this.prisma.fund.findMany({
      where: { kind: 'SAVINGS', archived: false },
      orderBy: { sortOrder: 'asc' },
    });
    const ids = funds.map((f) => f.id);
    const movements =
      ids.length === 0
        ? []
        : await this.prisma.movement.findMany({
            where: {
              OR: [{ toFundId: { in: ids } }, { fromFundId: { in: ids } }],
            },
            orderBy: { occurredOn: 'asc' },
          });

    const today = todayInLima();
    const firstMovement = movements[0]
      ? fromDbDate(movements[0].occurredOn)
      : today;
    const start = `${fromMonth ?? firstMovement.slice(0, 7)}-01`;
    const end = `${toMonth ?? today.slice(0, 7)}-01`;
    if (start > end) throw new BadRequestException('Rango de meses inválido');

    const months: string[] = [];
    for (let m = start; m <= end; m = addMonths(m, 1)) {
      months.push(m);
      if (months.length > MAX_MONTHS)
        throw new BadRequestException(`Máximo ${MAX_MONTHS} meses`);
    }

    const series = funds.map((f) => ({
      fundId: f.id,
      name: f.name,
      balancesCents: [] as number[],
    }));
    for (const month of months) {
      const nextMonth = addMonths(month, 1);
      for (const [i, f] of funds.entries()) {
        let balance = 0;
        for (const m of movements) {
          if (fromDbDate(m.occurredOn) >= nextMonth) break; // ordenados por fecha
          if (m.toFundId === f.id) balance += m.amountCents;
          if (m.fromFundId === f.id) balance -= m.amountCents;
        }
        series[i]!.balancesCents.push(balance);
      }
    }
    return {
      months: months.map((m) => m.slice(0, 7)),
      totalCents: months.map((_, i) =>
        series.reduce((s, f) => s + f.balancesCents[i]!, 0),
      ),
      funds: series,
    };
  }
}
