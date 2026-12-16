import { Injectable } from '@nestjs/common';
import { fundBalances } from '../common/balances.js';
import { fromDbDate } from '../common/dates.js';
import type { FundDto } from './funds.dto.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class FundsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(): Promise<FundDto[]> {
    const [funds, balances] = await Promise.all([
      this.prisma.fund.findMany({
        where: { archived: false },
        include: { goals: { orderBy: { sortOrder: 'asc' } } },
        orderBy: { sortOrder: 'asc' },
      }),
      fundBalances(this.prisma),
    ]);
    return funds.map((f) => {
      const balanceCents = balances.get(f.id) ?? 0;
      const active = f.goals.find((g) => !g.achievedOn);
      return {
        id: f.id,
        name: f.name,
        kind: f.kind,
        balanceCents,
        goals: f.goals.map((g) => ({
          id: g.id,
          name: g.name,
          targetCents: g.targetCents,
          achievedOn: g.achievedOn ? fromDbDate(g.achievedOn) : null,
          active: g.id === active?.id,
          percent: Math.min(
            100,
            Math.floor((balanceCents * 100) / g.targetCents),
          ),
        })),
      };
    });
  }
}
