import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  firstOfMonth,
  fromDbDate,
  isIsoDate,
  todayInLima,
  toDbDate,
} from '../common/dates.js';
import type { Db } from '../common/balances.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { LoanDto } from './loan.dto.js';
import { debtAt, principalForDebt, projectPayoff } from './loan-math.js';

@Injectable()
export class LoansService {
  constructor(private readonly prisma: PrismaService) {}

  async getSummary(asOf: string = todayInLima()): Promise<LoanDto> {
    const loan = await this.prisma.loan.findFirst({
      orderBy: { createdAt: 'asc' },
    });
    if (!loan) throw new NotFoundException('Aún no hay un préstamo registrado');
    const payments = await this.prisma.movement.findMany({
      where: { loanId: loan.id, type: 'LOAN_PAYMENT' },
      orderBy: [{ occurredOn: 'desc' }, { createdAt: 'desc' }],
    });
    const rows = payments.map((p) => ({
      date: fromDbDate(p.occurredOn),
      amountCents: p.amountCents,
    }));
    const terms = {
      principalCents: loan.principalCents,
      monthlyInterestBps: loan.monthlyInterestBps,
      startedOn: fromDbDate(loan.startedOn),
    };
    const debtCents = debtAt(terms, rows, asOf);

    const planned = await this.prisma.planLine.findMany({
      where: {
        kind: 'LOAN_PAYMENT',
        plan: {
          status: 'DRAFT',
          month: { gte: new Date(`${firstOfMonth(asOf)}T00:00:00Z`) },
        },
      },
      include: { plan: true },
    });
    const schedule = new Map<string, number>();
    for (const line of planned) {
      const key = fromDbDate(line.plan.month);
      schedule.set(key, (schedule.get(key) ?? 0) + line.amountCents);
    }
    const lastPayment =
      rows.length > 0
        ? rows.reduce((a, b) => (a.date >= b.date ? a : b)).amountCents
        : 0;
    const projection = projectPayoff(
      debtCents,
      loan.monthlyInterestBps,
      asOf,
      schedule,
      lastPayment,
    );

    const paidCents = rows.reduce((sum, p) => sum + p.amountCents, 0);
    return {
      id: loan.id,
      name: loan.name,
      principalCents: loan.principalCents,
      monthlyInterestBps: loan.monthlyInterestBps,
      startedOn: terms.startedOn,
      paidCents,
      debtCents,
      progressPercent: Math.min(
        100,
        Math.floor((paidCents * 100) / loan.principalCents),
      ),
      estimatedPayoffMonth: projection.payoffMonth,
      payments: payments.map((p) => ({
        id: p.id,
        occurredOn: fromDbDate(p.occurredOn),
        amountCents: p.amountCents,
        note: p.note,
      })),
    };
  }

  /** Corrige nombre, fecha de inicio y/o deuda actual (ajusta el monto original; no toca los pagos). */
  async update(dto: {
    name?: string;
    startedOn?: string;
    currentDebtCents?: number;
  }): Promise<LoanDto> {
    const loan = await this.prisma.loan.findFirst({
      orderBy: { createdAt: 'asc' },
    });
    if (!loan) throw new NotFoundException('Aún no hay un préstamo registrado');
    if (dto.startedOn !== undefined && !isIsoDate(dto.startedOn))
      throw new BadRequestException('Fecha inválida');
    const name = dto.name?.trim().replace(/\s+/g, ' ');
    if (dto.name !== undefined && !name)
      throw new BadRequestException('Escribe un nombre para el préstamo');
    const startedOn = dto.startedOn ?? fromDbDate(loan.startedOn);
    let principalCents = loan.principalCents;
    if (dto.currentDebtCents !== undefined) {
      const payments = await this.prisma.movement.findMany({
        where: { loanId: loan.id, type: 'LOAN_PAYMENT' },
      });
      const solved = principalForDebt(
        { monthlyInterestBps: loan.monthlyInterestBps, startedOn },
        payments.map((p) => ({
          date: fromDbDate(p.occurredOn),
          amountCents: p.amountCents,
        })),
        todayInLima(),
        dto.currentDebtCents,
      );
      if (solved === null || solved > 2_000_000_000)
        throw new BadRequestException(
          'Con los pagos ya registrados no se puede dejar la deuda en ese monto',
        );
      principalCents = solved;
    }
    await this.prisma.loan.update({
      where: { id: loan.id },
      data: {
        ...(name ? { name } : {}),
        startedOn: toDbDate(startedOn),
        principalCents,
      },
    });
    return this.getSummary();
  }

  async setInterest(monthlyInterestBps: number): Promise<LoanDto> {
    const loan = await this.prisma.loan.findFirst({
      orderBy: { createdAt: 'asc' },
    });
    if (!loan) throw new NotFoundException('Aún no hay un préstamo registrado');
    await this.prisma.loan.update({
      where: { id: loan.id },
      data: { monthlyInterestBps },
    });
    return this.getSummary();
  }

  /** Deuda actual dentro de una transacción (para validar que un pago no pase de lo que se debe). */
  async debtWithin(db: Db, loanId: string, asOf: string): Promise<number> {
    const loan = await db.loan.findUniqueOrThrow({ where: { id: loanId } });
    const payments = await db.movement.findMany({
      where: { loanId, type: 'LOAN_PAYMENT' },
    });
    return debtAt(
      {
        principalCents: loan.principalCents,
        monthlyInterestBps: loan.monthlyInterestBps,
        startedOn: fromDbDate(loan.startedOn),
      },
      payments.map((p) => ({
        date: fromDbDate(p.occurredOn),
        amountCents: p.amountCents,
      })),
      asOf,
    );
  }
}
