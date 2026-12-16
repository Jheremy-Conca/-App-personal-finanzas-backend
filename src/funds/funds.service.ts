import { Injectable } from '@nestjs/common';
import { fundBalances } from '../common/balances.js';
import { fromDbDate } from '../common/dates.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { FundDto } from './funds.dto.js';
import { estimateGoals } from './goal-estimate.js';

@Injectable()
export class FundsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(): Promise<FundDto[]> {
    const [funds, balances, planned] = await Promise.all([
      this.prisma.fund.findMany({
        where: { archived: false },
        include: { goals: { orderBy: { sortOrder: 'asc' } } },
        orderBy: { sortOrder: 'asc' },
      }),
      fundBalances(this.prisma),
      // aportes que el plan todavía no ejecutó (meses sin confirmar)
      this.prisma.planLine.findMany({
        where: {
          kind: 'FUND_TRANSFER',
          fundId: { not: null },
          plan: { status: 'DRAFT' },
        },
        include: { plan: true },
      }),
    ]);
    const inflowsByFund = new Map<string, Map<string, number>>();
    for (const line of planned) {
      const month = fromDbDate(line.plan.month).slice(0, 7);
      const perMonth =
        inflowsByFund.get(line.fundId!) ?? new Map<string, number>();
      perMonth.set(month, (perMonth.get(month) ?? 0) + line.amountCents);
      inflowsByFund.set(line.fundId!, perMonth);
    }

    return funds.map((f) => {
      const balanceCents = balances.get(f.id) ?? 0;
      const estimates = estimateGoals(
        balanceCents,
        f.goals,
        inflowsByFund.get(f.id) ?? new Map(),
      );
      const active = f.goals.find(
        (g) => !estimates.get(g.id)?.reached && !g.achievedOn,
      );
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
          reached: estimates.get(g.id)?.reached ?? false,
          estimatedMonth: estimates.get(g.id)?.month ?? null,
        })),
      };
    });
  }
}
