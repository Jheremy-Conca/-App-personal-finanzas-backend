import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { fundBalances } from '../common/balances.js';
import { fromDbDate, isIsoDate, toDbDate } from '../common/dates.js';
import { debtAt } from '../loans/loan-math.js';
import { shapeError } from '../movements/movement-rules.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { type Backup, BACKUP_VERSION, backupSchema } from './backup.schema.js';
import { centsToSoles, toCsv } from './csv.js';

export const CSV_DATASETS = [
  'movimientos',
  'fondos',
  'metas',
  'plan',
  'prestamo',
] as const;
export type CsvDataset = (typeof CSV_DATASETS)[number];

const iso = (d: Date) => d.toISOString();
const day = (d: Date | null) => (d ? fromDbDate(d) : null);

@Injectable()
export class BackupService {
  constructor(private readonly prisma: PrismaService) {}

  /** Copia completa de los datos financieros (sin usuario, contraseña ni sesiones). */
  async exportJson(): Promise<Backup> {
    const [
      funds,
      categories,
      goals,
      loans,
      plans,
      planLines,
      movements,
      receivables,
    ] = await Promise.all([
      this.prisma.fund.findMany({ orderBy: { sortOrder: 'asc' } }),
      this.prisma.category.findMany({ orderBy: { sortOrder: 'asc' } }),
      this.prisma.goal.findMany({ orderBy: { sortOrder: 'asc' } }),
      this.prisma.loan.findMany({ orderBy: { createdAt: 'asc' } }),
      this.prisma.monthlyPlan.findMany({ orderBy: { month: 'asc' } }),
      this.prisma.planLine.findMany({
        orderBy: [{ planId: 'asc' }, { sortOrder: 'asc' }],
      }),
      this.prisma.movement.findMany({
        orderBy: [{ occurredOn: 'asc' }, { createdAt: 'asc' }],
      }),
      this.prisma.receivable.findMany({
        orderBy: { createdAt: 'asc' },
        include: { payments: { orderBy: { createdAt: 'asc' } } },
      }),
    ]);
    return {
      version: BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
      funds: funds.map((f) => ({
        id: f.id,
        name: f.name,
        kind: f.kind,
        sortOrder: f.sortOrder,
        archived: f.archived,
        createdAt: iso(f.createdAt),
      })),
      categories: categories.map((c) => ({
        id: c.id,
        name: c.name,
        sortOrder: c.sortOrder,
        archived: c.archived,
      })),
      goals: goals.map((g) => ({
        id: g.id,
        fundId: g.fundId,
        name: g.name,
        targetCents: g.targetCents,
        sortOrder: g.sortOrder,
        achievedOn: day(g.achievedOn),
        createdAt: iso(g.createdAt),
      })),
      loans: loans.map((l) => ({
        id: l.id,
        name: l.name,
        principalCents: l.principalCents,
        monthlyInterestBps: l.monthlyInterestBps,
        startedOn: fromDbDate(l.startedOn),
        createdAt: iso(l.createdAt),
      })),
      plans: plans.map((p) => ({
        id: p.id,
        month: fromDbDate(p.month),
        salaryCents: p.salaryCents,
        gratificationCents: p.gratificationCents,
        status: p.status,
        confirmedAt: p.confirmedAt ? iso(p.confirmedAt) : null,
        actualSalaryCents: p.actualSalaryCents,
        actualGratificationCents: p.actualGratificationCents,
      })),
      planLines: planLines.map((l) => ({
        id: l.id,
        planId: l.planId,
        source: l.source,
        kind: l.kind,
        label: l.label,
        amountCents: l.amountCents,
        confirmedCents: l.confirmedCents,
        fundId: l.fundId,
        categoryId: l.categoryId,
        sortOrder: l.sortOrder,
      })),
      movements: movements.map((m) => ({
        id: m.id,
        type: m.type,
        occurredOn: fromDbDate(m.occurredOn),
        amountCents: m.amountCents,
        fromFundId: m.fromFundId,
        toFundId: m.toFundId,
        categoryId: m.categoryId,
        loanId: m.loanId,
        planId: m.planId,
        planLineId: m.planLineId,
        note: m.note,
        createdAt: iso(m.createdAt),
      })),
      receivables: receivables.map((r) => ({
        id: r.id,
        personName: r.personName,
        amountCents: r.amountCents,
        lentOn: fromDbDate(r.lentOn),
        note: r.note,
        createdAt: iso(r.createdAt),
        payments: r.payments.map((p) => ({
          id: p.id,
          paidOn: fromDbDate(p.paidOn),
          amountCents: p.amountCents,
          note: p.note,
          createdAt: iso(p.createdAt),
        })),
      })),
    };
  }

  async exportCsv(dataset: CsvDataset): Promise<string> {
    const b = await this.exportJson();
    const fund = new Map(b.funds.map((f) => [f.id, f.name]));
    const cat = new Map(b.categories.map((c) => [c.id, c.name]));
    switch (dataset) {
      case 'movimientos':
        return toCsv(
          [
            'fecha',
            'tipo',
            'monto_soles',
            'monto_centimos',
            'origen',
            'destino',
            'categoria',
            'nota',
            'id',
          ],
          [...b.movements]
            .reverse()
            .map((m) => [
              m.occurredOn,
              m.type,
              centsToSoles(m.amountCents),
              m.amountCents,
              m.fromFundId ? fund.get(m.fromFundId) : '',
              m.toFundId ? fund.get(m.toFundId) : '',
              m.categoryId ? cat.get(m.categoryId) : '',
              m.note ?? '',
              m.id,
            ]),
          [4, 5, 6, 7],
        );
      case 'fondos': {
        const balances = await fundBalances(this.prisma);
        return toCsv(
          ['fondo', 'tipo', 'saldo_soles', 'saldo_centimos'],
          b.funds.map((f) => [
            f.name,
            f.kind,
            centsToSoles(balances.get(f.id) ?? 0),
            balances.get(f.id) ?? 0,
          ]),
          [0],
        );
      }
      case 'metas': {
        const balances = await fundBalances(this.prisma);
        return toCsv(
          [
            'fondo',
            'meta',
            'monto_meta_soles',
            'saldo_fondo_soles',
            'porcentaje',
          ],
          b.goals.map((g) => {
            const bal = balances.get(g.fundId) ?? 0;
            return [
              fund.get(g.fundId),
              g.name,
              centsToSoles(g.targetCents),
              centsToSoles(bal),
              Math.min(100, Math.floor((bal * 100) / g.targetCents)),
            ];
          }),
          [0, 1],
        );
      }
      case 'plan': {
        const month = new Map(b.plans.map((p) => [p.id, p]));
        return toCsv(
          [
            'mes',
            'estado',
            'fuente',
            'tipo',
            'concepto',
            'destino_o_categoria',
            'planeado_soles',
            'ajustado_soles',
          ],
          b.planLines
            .map((l) => {
              const p = month.get(l.planId)!;
              return [
                p.month.slice(0, 7),
                p.status,
                l.source,
                l.kind,
                l.label,
                (l.fundId
                  ? fund.get(l.fundId)
                  : l.categoryId
                    ? cat.get(l.categoryId)
                    : '') ?? '',
                centsToSoles(l.amountCents),
                l.confirmedCents === null ? '' : centsToSoles(l.confirmedCents),
              ];
            })
            .sort((a, z) => String(a[0]).localeCompare(String(z[0]))),
          [4, 5],
        );
      }
      case 'prestamo': {
        const loanIds = new Set(b.loans.map((l) => l.id));
        return toCsv(
          ['fecha', 'monto_soles', 'monto_centimos', 'nota'],
          b.movements
            .filter(
              (m) =>
                m.type === 'LOAN_PAYMENT' && m.loanId && loanIds.has(m.loanId),
            )
            .map((m) => [
              m.occurredOn,
              centsToSoles(m.amountCents),
              m.amountCents,
              m.note ?? '',
            ]),
          [3],
        );
      }
    }
  }

  /** Valida un respaldo sin tocar nada. Lanza 400 con el motivo si algo está mal. */
  validate(raw: unknown): Backup {
    const parsed = backupSchema.safeParse(raw);
    if (!parsed.success) {
      const issue = parsed.error.issues[0]!;
      throw new BadRequestException(
        `El archivo no es un respaldo válido: ${issue.path.join('.') || 'formato'} (${issue.message})`,
      );
    }
    const b = parsed.data;
    const ids = (rows: { id: string }[], what: string) => {
      const set = new Set(rows.map((r) => r.id));
      if (set.size !== rows.length)
        throw new BadRequestException(`El respaldo tiene ${what} repetidos`);
      return set;
    };
    const fundIds = ids(b.funds, 'fondos');
    const catIds = ids(b.categories, 'categorías');
    const loanIds = ids(b.loans, 'préstamos');
    const planIds = ids(b.plans, 'planes');
    const lineIds = ids(b.planLines, 'líneas de plan');
    ids(b.goals, 'metas');
    ids(b.movements, 'movimientos');
    if (new Set(b.funds.map((f) => f.name)).size !== b.funds.length)
      throw new BadRequestException(
        'El respaldo tiene fondos con el mismo nombre',
      );
    if (new Set(b.categories.map((c) => c.name)).size !== b.categories.length)
      throw new BadRequestException(
        'El respaldo tiene categorías con el mismo nombre',
      );
    if (new Set(b.plans.map((p) => p.month)).size !== b.plans.length)
      throw new BadRequestException(
        'El respaldo tiene meses de plan repetidos',
      );

    const ref = (id: string | null, set: Set<string>, what: string) => {
      if (id !== null && !set.has(id))
        throw new BadRequestException(
          `El respaldo hace referencia a ${what} que no existe`,
        );
    };
    for (const g of b.goals) ref(g.fundId, fundIds, 'un fondo');
    for (const p of b.plans)
      if (!isIsoDate(p.month))
        throw new BadRequestException('Fecha de plan inválida');
    for (const l of b.planLines) {
      ref(l.planId, planIds, 'un plan');
      ref(l.fundId, fundIds, 'un fondo');
      ref(l.categoryId, catIds, 'una categoría');
    }
    for (const m of b.movements) {
      if (!isIsoDate(m.occurredOn))
        throw new BadRequestException('Fecha de movimiento inválida');
      ref(m.fromFundId, fundIds, 'un fondo');
      ref(m.toFundId, fundIds, 'un fondo');
      ref(m.categoryId, catIds, 'una categoría');
      ref(m.loanId, loanIds, 'un préstamo');
      ref(m.planId, planIds, 'un plan');
      ref(m.planLineId, lineIds, 'una línea de plan');
      const problem = shapeError(m);
      if (problem)
        throw new BadRequestException(
          `Un movimiento del respaldo es inválido: ${problem}`,
        );
    }
    ids(b.receivables, 'préstamos a otras personas');
    for (const r of b.receivables) {
      if (!isIsoDate(r.lentOn))
        throw new BadRequestException('Fecha de "Me deben" inválida');
      ids(r.payments, 'pagos de "Me deben"');
      for (const p of r.payments)
        if (!isIsoDate(p.paidOn))
          throw new BadRequestException('Fecha de pago de "Me deben" inválida');
      if (r.payments.reduce((s, p) => s + p.amountCents, 0) > r.amountCents)
        throw new ConflictException(
          `El respaldo tiene pagos de "${r.personName}" por encima de lo prestado`,
        );
    }
    // El dinero tiene que cuadrar: ningún fondo en negativo ni deuda negativa
    const balances = new Map<string, number>();
    for (const m of b.movements) {
      if (m.toFundId)
        balances.set(
          m.toFundId,
          (balances.get(m.toFundId) ?? 0) + m.amountCents,
        );
      if (m.fromFundId)
        balances.set(
          m.fromFundId,
          (balances.get(m.fromFundId) ?? 0) - m.amountCents,
        );
    }
    for (const f of b.funds) {
      if ((balances.get(f.id) ?? 0) < 0)
        throw new ConflictException(
          `El respaldo deja el fondo "${f.name}" en negativo`,
        );
    }
    for (const loan of b.loans) {
      const payments = b.movements
        .filter((m) => m.loanId === loan.id && m.type === 'LOAN_PAYMENT')
        .map((m) => ({ date: m.occurredOn, amountCents: m.amountCents }));
      const last = payments.reduce(
        (a, p) => (p.date > a ? p.date : a),
        loan.startedOn,
      );
      if (debtAt(loan, payments, last) < 0)
        throw new ConflictException(
          'El respaldo paga el préstamo por encima de la deuda',
        );
    }
    return b;
  }

  /**
   * Restaura: BORRA todos los datos financieros actuales y carga los del respaldo, en una sola
   * transacción (si algo falla, queda todo como estaba). El usuario y la sesión no se tocan.
   */
  async restore(raw: unknown) {
    const b = this.validate(raw);
    await this.prisma.$transaction(
      async (tx) => {
        await tx.movement.deleteMany();
        await tx.receivable.deleteMany();
        await tx.planLine.deleteMany();
        await tx.monthlyPlan.deleteMany();
        await tx.goal.deleteMany();
        await tx.loan.deleteMany();
        await tx.category.deleteMany();
        await tx.fund.deleteMany();

        await tx.fund.createMany({
          data: b.funds.map((f) => ({
            ...f,
            createdAt: new Date(f.createdAt),
          })),
        });
        await tx.category.createMany({ data: b.categories });
        await tx.goal.createMany({
          data: b.goals.map((g) => ({
            ...g,
            achievedOn: g.achievedOn ? toDbDate(g.achievedOn) : null,
            createdAt: new Date(g.createdAt),
          })),
        });
        await tx.loan.createMany({
          data: b.loans.map((l) => ({
            ...l,
            startedOn: toDbDate(l.startedOn),
            createdAt: new Date(l.createdAt),
          })),
        });
        await tx.monthlyPlan.createMany({
          data: b.plans.map((p) => ({
            ...p,
            month: toDbDate(p.month),
            confirmedAt: p.confirmedAt ? new Date(p.confirmedAt) : null,
          })),
        });
        await tx.planLine.createMany({ data: b.planLines });
        await tx.movement.createMany({
          data: b.movements.map((m) => ({
            ...m,
            occurredOn: toDbDate(m.occurredOn),
            createdAt: new Date(m.createdAt),
          })),
        });
        for (const r of b.receivables) {
          const { payments, ...rest } = r;
          await tx.receivable.create({
            data: {
              ...rest,
              lentOn: toDbDate(r.lentOn),
              createdAt: new Date(r.createdAt),
              payments: {
                create: payments.map((p) => ({
                  ...p,
                  paidOn: toDbDate(p.paidOn),
                  createdAt: new Date(p.createdAt),
                })),
              },
            },
          });
        }
      },
      { timeout: 60_000, maxWait: 10_000 },
    );
    return {
      funds: b.funds.length,
      movements: b.movements.length,
      plans: b.plans.length,
      goals: b.goals.length,
      loans: b.loans.length,
      categories: b.categories.length,
      receivables: b.receivables.length,
    };
  }
}
