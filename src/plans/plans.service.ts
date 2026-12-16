import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { firstOfMonth, fromDbDate, toDbDate } from '../common/dates.js';
import {
  type MovementInput,
  MovementsService,
} from '../movements/movements.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface ConfirmPlanOptions {
  /** Día en que cobraste (YYYY-MM-DD). */
  payDate: string;
  /** Sueldo real, si es distinto del esperado en el plan. */
  salaryCents?: number;
  /** Gratificación real, si es distinta de la estimada. */
  gratificationCents?: number;
}

@Injectable()
export class PlansService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly movements: MovementsService,
  ) {}

  /**
   * Día de pago: convierte el plan del mes en movimientos reales, todo o nada (una transacción).
   *  1. Ingresa sueldo (y gratificación) al fondo "Disponible".
   *  2. Cada línea sale de "Disponible": gasto fijo → EXPENSE, fondo → TRANSFER, cuota → LOAN_PAYMENT.
   * Si el reparto pasa del dinero que entró, NO confirma (409). Si sobra, queda en "Disponible".
   */
  async confirm(month: string, options: ConfirmPlanOptions) {
    const monthStart = firstOfMonth(month);
    return this.prisma.$transaction(async (tx) => {
      const plan = await tx.monthlyPlan.findUnique({
        where: { month: toDbDate(monthStart) },
        include: { lines: { orderBy: { sortOrder: 'asc' } } },
      });
      if (!plan)
        throw new NotFoundException(
          `No hay plan para ${monthStart.slice(0, 7)}`,
        );
      if (plan.status === 'CONFIRMED')
        throw new ConflictException('Este mes ya fue confirmado');

      const salaryCents = options.salaryCents ?? plan.salaryCents;
      const gratificationCents =
        options.gratificationCents ?? plan.gratificationCents;

      const sum = (source: 'SALARY' | 'GRATIFICATION') =>
        plan.lines
          .filter((l) => l.source === source)
          .reduce((s, l) => s + l.amountCents, 0);
      const salaryLines = sum('SALARY');
      const gratLines = sum('GRATIFICATION');
      const shortfall =
        Math.max(0, salaryLines - salaryCents) +
        Math.max(0, gratLines - gratificationCents);
      if (shortfall > 0) {
        throw new ConflictException({
          statusCode: 409,
          message: `Al reparto le faltan S/ ${(shortfall / 100).toFixed(2)}. Ajusta las líneas antes de confirmar.`,
          shortfallCents: shortfall,
        });
      }

      const available = await tx.fund.findFirst({
        where: { kind: 'AVAILABLE', archived: false },
      });
      if (!available)
        throw new ConflictException('No existe el fondo "Disponible"');

      const label = monthStart.slice(0, 7);
      const inputs: MovementInput[] = [];
      inputs.push({
        type: 'INCOME',
        occurredOn: options.payDate,
        amountCents: salaryCents,
        toFundId: available.id,
        note: `Sueldo ${label}`,
      });
      if (gratificationCents > 0) {
        inputs.push({
          type: 'INCOME',
          occurredOn: options.payDate,
          amountCents: gratificationCents,
          toFundId: available.id,
          note: `Gratificación ${label}`,
        });
      }
      for (const line of plan.lines) {
        const base = {
          occurredOn: options.payDate,
          amountCents: line.amountCents,
          note: `${line.label} (plan ${label})`,
        };
        if (line.kind === 'FIXED_EXPENSE') {
          inputs.push({
            ...base,
            type: 'EXPENSE',
            fromFundId: available.id,
            categoryId: line.categoryId,
          });
        } else if (line.kind === 'FUND_TRANSFER') {
          inputs.push({
            ...base,
            type: 'TRANSFER',
            fromFundId: available.id,
            toFundId: line.fundId,
          });
        } else {
          inputs.push({
            ...base,
            type: 'LOAN_PAYMENT',
            fromFundId: available.id,
          });
        }
      }
      await this.movements.insertMany(tx, inputs);

      await tx.monthlyPlan.update({
        where: { id: plan.id },
        data: {
          status: 'CONFIRMED',
          confirmedAt: new Date(),
          salaryCents,
          gratificationCents,
        },
      });
      const surplusCents =
        salaryCents + gratificationCents - salaryLines - gratLines;
      return { month: label, movementsCreated: inputs.length, surplusCents };
    });
  }

  async list() {
    const plans = await this.prisma.monthlyPlan.findMany({
      orderBy: { month: 'asc' },
      include: { lines: true },
    });
    return plans.map((p) => ({
      month: fromDbDate(p.month).slice(0, 7),
      status: p.status,
      salaryCents: p.salaryCents,
      gratificationCents: p.gratificationCents,
      plannedCents: p.lines.reduce((s, l) => s + l.amountCents, 0),
    }));
  }
}
