import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import {
  firstOfMonth,
  fromDbDate,
  isIsoDate,
  todayInLima,
  toDbDate,
} from '../common/dates.js';
import {
  type MovementInput,
  MovementsService,
} from '../movements/movements.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  ConfirmPlanResultDto,
  PlanDetailDto,
  PlanSummaryDto,
} from './plans.dto.js';

export interface ConfirmPlanOptions {
  /** Día en que cobraste (YYYY-MM-DD). Por defecto, hoy en Lima. */
  payDate?: string;
  /** Sueldo real, si es distinto del esperado en el plan. */
  salaryCents?: number;
  /** Gratificación real, si es distinta de la estimada. */
  gratificationCents?: number;
  /** Ajustes a los montos propuestos. Monto 0 = quitar la línea. */
  lines?: { id: string; amountCents: number }[];
}

export function parseMonth(value: string): string {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value))
    throw new BadRequestException('El mes debe ser YYYY-MM');
  return `${value}-01`;
}

const nextMonthStart = (first: string): Date => {
  const y = Number(first.slice(0, 4));
  const m = Number(first.slice(5, 7));
  return new Date(Date.UTC(y + Math.floor(m / 12), m % 12, 1));
};

@Injectable()
export class PlansService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly movements: MovementsService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.ensureDecember2026().catch(() => undefined);
  }

  /**
   * El sueldo de diciembre de 2026 también cuenta. Si ese mes no existe, se crea pendiente
   * (DRAFT) copiando el reparto normal de octubre (octubre a diciembre llevan el mismo).
   * Si ya existe (incluso confirmado), no hace nada. Sin plan de octubre de 2027 tampoco.
   */
  async ensureDecember2026(): Promise<boolean> {
    const month = toDbDate('2026-12-01');
    if (await this.prisma.monthlyPlan.findUnique({ where: { month } }))
      return false;
    const model = await this.prisma.monthlyPlan.findUnique({
      where: { month: toDbDate('2027-10-01') },
      include: { lines: { orderBy: { sortOrder: 'asc' } } },
    });
    if (!model) return false;
    await this.prisma.monthlyPlan.create({
      data: {
        month,
        salaryCents: model.salaryCents,
        gratificationCents: 0,
        lines: {
          create: model.lines
            .filter((l) => l.source === 'SALARY')
            .map((l) => ({
              source: l.source,
              kind: l.kind,
              label: l.label,
              amountCents: l.amountCents,
              fundId: l.fundId,
              categoryId: l.categoryId,
              sortOrder: l.sortOrder,
            })),
        },
      },
    });
    return true;
  }

  /**
   * Día de pago: convierte el plan del mes en movimientos reales, todo o nada (una transacción).
   *  0. Aplica tus ajustes a los montos propuestos (monto 0 = quitar la línea).
   *  1. Ingresa sueldo (y gratificación) al fondo "Disponible".
   *  2. Cada línea sale de "Disponible": gasto fijo → EXPENSE, fondo → TRANSFER, cuota → LOAN_PAYMENT.
   * Si el reparto pasa del dinero que entró, NO confirma (409). Si sobra, queda en "Disponible".
   */
  async confirm(
    month: string,
    options: ConfirmPlanOptions = {},
  ): Promise<ConfirmPlanResultDto> {
    const monthStart =
      month.length === 7 ? parseMonth(month) : firstOfMonth(month);
    const payDate = options.payDate ?? todayInLima();
    if (!isIsoDate(payDate))
      throw new BadRequestException('Fecha de cobro inválida');

    return this.prisma.$transaction(async (tx) => {
      const found = await tx.monthlyPlan.findUnique({
        where: { month: toDbDate(monthStart) },
      });
      if (!found)
        throw new NotFoundException(
          `No hay plan para ${monthStart.slice(0, 7)}`,
        );
      if (found.status === 'CONFIRMED')
        throw new ConflictException('Este mes ya fue confirmado');

      // Tus ajustes se guardan aparte: el monto planeado original se conserva para compararlo con lo real.
      for (const adj of options.lines ?? []) {
        const line = await tx.planLine.findFirst({
          where: { id: adj.id, planId: found.id },
        });
        if (!line)
          throw new BadRequestException(
            'Una de las líneas no pertenece a este plan',
          );
        await tx.planLine.update({
          where: { id: line.id },
          data: { confirmedCents: adj.amountCents },
        });
      }
      const plan = await tx.monthlyPlan.findUniqueOrThrow({
        where: { id: found.id },
        include: { lines: { orderBy: { sortOrder: 'asc' } } },
      });
      const effective = (l: {
        amountCents: number;
        confirmedCents: number | null;
      }) => l.confirmedCents ?? l.amountCents;

      const salaryCents = options.salaryCents ?? plan.salaryCents;
      const gratificationCents =
        options.gratificationCents ?? plan.gratificationCents;

      const sum = (source: 'SALARY' | 'GRATIFICATION') =>
        plan.lines
          .filter((l) => l.source === source)
          .reduce((s, l) => s + effective(l), 0);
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
      if (salaryCents > 0) {
        inputs.push({
          type: 'INCOME',
          occurredOn: payDate,
          amountCents: salaryCents,
          planId: plan.id,
          toFundId: available.id,
          note: `Sueldo ${label}`,
        });
      }
      if (gratificationCents > 0) {
        inputs.push({
          type: 'INCOME',
          occurredOn: payDate,
          amountCents: gratificationCents,
          planId: plan.id,
          toFundId: available.id,
          note: `Gratificación ${label}`,
        });
      }
      for (const line of plan.lines) {
        if (effective(line) === 0) continue; // línea quitada este mes
        const base = {
          occurredOn: payDate,
          amountCents: effective(line),
          note: `${line.label} (plan ${label})`,
          planLineId: line.id,
          planId: plan.id,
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
      if (inputs.length === 0)
        throw new BadRequestException('No hay nada que confirmar este mes');
      await this.movements.insertMany(tx, inputs);

      await tx.monthlyPlan.update({
        where: { id: plan.id },
        data: {
          status: 'CONFIRMED',
          confirmedAt: new Date(),
          actualSalaryCents: salaryCents,
          actualGratificationCents: gratificationCents,
        },
      });
      return {
        month: label,
        movementsCreated: inputs.length,
        surplusCents:
          salaryCents + gratificationCents - salaryLines - gratLines,
      };
    });
  }

  async list(): Promise<PlanSummaryDto[]> {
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

  /** Detalle de un mes: lo planeado frente a lo realmente registrado. */
  async detail(month: string): Promise<PlanDetailDto> {
    const first = parseMonth(month);
    const plan = await this.prisma.monthlyPlan.findUnique({
      where: { month: toDbDate(first) },
      include: {
        lines: {
          orderBy: { sortOrder: 'asc' },
          include: { fund: true, category: true, movements: true },
        },
      },
    });
    if (!plan) throw new NotFoundException(`No hay plan para ${month}`);

    const confirmed = plan.status === 'CONFIRMED';
    const window = { gte: toDbDate(first), lt: nextMonthStart(first) };
    const personal = await this.prisma.fund.findFirst({
      where: { kind: 'PERSONAL', archived: false },
    });
    const [incomeAgg, spentAgg] = await Promise.all([
      confirmed
        ? this.prisma.movement.aggregate({
            _sum: { amountCents: true },
            where: { type: 'INCOME', planId: plan.id }, // por vínculo: se cobre el día que se cobre
          })
        : null,
      personal
        ? this.prisma.movement.aggregate({
            _sum: { amountCents: true },
            where: {
              type: 'EXPENSE',
              fromFundId: personal.id,
              occurredOn: window,
            },
          })
        : null,
    ]);

    const plannedCents = plan.lines.reduce((s, l) => s + l.amountCents, 0);
    const incomePlanned = plan.salaryCents + plan.gratificationCents;
    return {
      month,
      status: plan.status,
      confirmedAt: plan.confirmedAt?.toISOString() ?? null,
      salaryCents: plan.salaryCents,
      gratificationCents: plan.gratificationCents,
      plannedCents,
      differenceCents: incomePlanned - plannedCents,
      income: {
        plannedCents: incomePlanned,
        realCents: confirmed ? (incomeAgg?._sum.amountCents ?? 0) : null,
      },
      personalSpending: {
        budgetCents: plan.lines
          .filter((l) => personal && l.fundId === personal.id)
          .reduce((s, l) => s + l.amountCents, 0),
        spentCents: spentAgg?._sum.amountCents ?? 0,
      },
      lines: plan.lines.map((l) => ({
        id: l.id,
        source: l.source,
        kind: l.kind,
        label: l.label,
        amountCents: l.amountCents,
        fundName: l.fund?.name ?? null,
        categoryName: l.category?.name ?? null,
        realCents: confirmed
          ? l.movements.reduce((s, m) => s + m.amountCents, 0)
          : null,
      })),
    };
  }
}
