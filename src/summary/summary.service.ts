import { Injectable, NotFoundException } from '@nestjs/common';
import { fromDbDate, todayInLima } from '../common/dates.js';
import { weeksLeftInMonth } from '../common/weeks.js';
import { FundsService } from '../funds/funds.service.js';
import { LoansService } from '../loans/loans.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { SummaryDto } from './summary.dto.js';

@Injectable()
export class SummaryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly funds: FundsService,
    private readonly loans: LoansService,
  ) {}

  async get(today: string = todayInLima()): Promise<SummaryDto> {
    const funds = await this.funds.list();
    const personalCents = funds
      .filter((f) => f.kind === 'PERSONAL')
      .reduce((s, f) => s + f.balanceCents, 0);
    const availableCents = funds
      .filter((f) => f.kind === 'AVAILABLE')
      .reduce((s, f) => s + f.balanceCents, 0);
    const monthCents = Math.max(0, personalCents + availableCents);
    const weeksLeft = weeksLeftInMonth(today);

    const goals = funds.flatMap((f) => {
      const goal = f.goals.find((g) => g.active);
      return goal
        ? [
            {
              fundId: f.id,
              fundName: f.name,
              goalName: goal.name,
              targetCents: goal.targetCents,
              balanceCents: f.balanceCents,
              percent: goal.percent,
            },
          ]
        : [];
    });

    const loan = await this.loans.getSummary(today).catch((e: unknown) => {
      if (e instanceof NotFoundException) return null;
      throw e;
    });

    const nextPlan = await this.prisma.monthlyPlan.findFirst({
      where: { status: 'DRAFT' },
      orderBy: { month: 'asc' },
    });

    return {
      today,
      month: today.slice(0, 7),
      spendable: {
        monthCents,
        weekCents: Math.floor(monthCents / weeksLeft),
        weeksLeft,
        personalCents,
        availableCents,
      },
      goals,
      loan: loan && {
        debtCents: loan.debtCents,
        principalCents: loan.principalCents,
        progressPercent: loan.progressPercent,
        estimatedPayoffMonth: loan.estimatedPayoffMonth,
      },
      nextStep: nextPlan
        ? {
            kind: 'CONFIRM_PLAN',
            month: fromDbDate(nextPlan.month).slice(0, 7),
            expectedSalaryCents: nextPlan.salaryCents,
          }
        : { kind: 'NONE', month: null, expectedSalaryCents: null },
    };
  }
}
