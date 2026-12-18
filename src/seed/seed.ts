import type { PrismaClient } from '../generated/prisma/client.js';
import { toDbDate } from '../common/dates.js';

/** Soles enteros → céntimos. (Todos los montos del seed son soles enteros.) */
const S = (soles: number) => soles * 100;

export const CUT_OFF_DATE = '2026-12-16';

const FUNDS = [
  { name: 'Disponible', kind: 'AVAILABLE' },
  { name: 'Gastos personales', kind: 'PERSONAL' },
  { name: 'Emergencia', kind: 'SAVINGS' },
  { name: 'Tarjeta de video', kind: 'SAVINGS' },
  { name: 'Dota 2', kind: 'SAVINGS' },
  { name: 'Monitor', kind: 'SAVINGS' },
  { name: 'Meta grande', kind: 'SAVINGS' },
  { name: 'Estudios', kind: 'SAVINGS' },
  { name: 'CTS', kind: 'CTS' }, // se registra aparte: no cuenta como disponible
] as const;

const CATEGORIES = [
  'Comida',
  'Transporte',
  'Salud',
  'Ocio',
  'Ropa',
  'Hogar',
  'Servicios',
  'Familia',
  'Estudios',
  'Compras de metas',
  'Hormiga',
  'Otros',
];

const OPENING: Record<string, number> = {
  Emergencia: S(1100),
  'Tarjeta de video': S(300),
  'Dota 2': S(120),
  Disponible: S(100),
};

const GOALS = [
  { fund: 'Dota 2', name: 'Arcana', target: S(445) },
  { fund: 'Emergencia', name: 'Emergencia', target: S(2500) },
  { fund: 'Emergencia', name: 'Emergencia ampliada', target: S(3100) },
  { fund: 'Tarjeta de video', name: 'Tarjeta de video', target: S(2500) },
  { fund: 'Monitor', name: 'Monitor', target: S(1000) },
];

/** Gastos fijos de todos los meses (263). */
const FIXED = [
  { label: 'Servicios', amount: S(100), category: 'Servicios' },
  { label: 'Internet', amount: S(33), category: 'Servicios' },
  { label: 'Comida de la casa', amount: S(40), category: 'Comida' },
  { label: 'Mamá', amount: S(40), category: 'Familia' },
  { label: 'Hermana', amount: S(50), category: 'Familia' },
];

type Split = { loan?: number } & Partial<Record<string, number>>;
const JAN_JUL: Split = {
  loan: 350,
  Emergencia: 300,
  'Tarjeta de video': 200,
  'Dota 2': 100,
  'Gastos personales': 217,
};
const AUG: Split = {
  loan: 350,
  Monitor: 500,
  'Dota 2': 100,
  'Gastos personales': 217,
};
const SEP: Split = {
  loan: 200,
  Monitor: 500,
  'Dota 2': 100,
  'Gastos personales': 250,
  'Meta grande': 117,
};
const OCT_DEC: Split = {
  'Dota 2': 100,
  'Gastos personales': 250,
  'Meta grande': 600,
  Estudios: 217,
};

const planFor = (month: number): Split =>
  month <= 7 ? JAN_JUL : month === 8 ? AUG : month === 9 ? SEP : OCT_DEC;

/** Gratificaciones estimadas por mes de 2027 (julio y diciembre). */
const GRATIFICATIONS: Record<
  number,
  { total: number; split: Record<string, number> }
> = {
  7: { total: S(817), split: { 'Tarjeta de video': S(817) } },
  12: {
    total: S(817),
    split: { 'Meta grande': S(500), 'Gastos personales': S(317) },
  },
};

export const SALARY_CENTS = S(1430);

/** Carga los datos iniciales. Solo funciona sobre una base VACÍA. */
export async function runSeed(prisma: PrismaClient): Promise<void> {
  if ((await prisma.fund.count()) > 0)
    throw new Error(
      'La base ya tiene fondos; el seed solo corre en una base vacía.',
    );

  await prisma.$transaction(
    async (tx) => {
      const funds = new Map<string, string>();
      for (const [i, f] of FUNDS.entries()) {
        const row = await tx.fund.create({
          data: { name: f.name, kind: f.kind, sortOrder: i },
        });
        funds.set(f.name, row.id);
      }
      const cats = new Map<string, string>();
      for (const [i, name] of CATEGORIES.entries()) {
        cats.set(
          name,
          (
            await tx.category.upsert({
              where: { name },
              update: {},
              create: { name, sortOrder: i },
            })
          ).id,
        );
      }
      const fundId = (name: string) =>
        funds.get(name) ??
        (() => {
          throw new Error(`Fondo desconocido: ${name}`);
        })();

      for (const [name, cents] of Object.entries(OPENING)) {
        await tx.movement.create({
          data: {
            type: 'OPENING',
            occurredOn: toDbDate(CUT_OFF_DATE),
            amountCents: cents,
            toFundId: fundId(name),
            note: 'Saldo inicial',
          },
        });
      }
      for (const [i, g] of GOALS.entries()) {
        await tx.goal.create({
          data: {
            fundId: fundId(g.fund),
            name: g.name,
            targetCents: g.target,
            sortOrder: i,
          },
        });
      }
      await tx.loan.create({
        data: {
          name: 'Préstamo',
          principalCents: S(3000),
          monthlyInterestBps: 0,
          startedOn: toDbDate(CUT_OFF_DATE),
        },
      });

      for (let month = 1; month <= 12; month++) {
        const grat = GRATIFICATIONS[month];
        const plan = await tx.monthlyPlan.create({
          data: {
            month: toDbDate(`2027-${String(month).padStart(2, '0')}-01`),
            salaryCents: SALARY_CENTS,
            gratificationCents: grat?.total ?? 0,
          },
        });
        let order = 0;
        for (const f of FIXED) {
          await tx.planLine.create({
            data: {
              planId: plan.id,
              kind: 'FIXED_EXPENSE',
              label: f.label,
              amountCents: f.amount,
              categoryId: cats.get(f.category)!,
              sortOrder: order++,
            },
          });
        }
        const split = planFor(month);
        for (const [key, amount] of Object.entries(split)) {
          if (key === 'loan') {
            await tx.planLine.create({
              data: {
                planId: plan.id,
                kind: 'LOAN_PAYMENT',
                label: 'Préstamo',
                amountCents: S(amount!),
                sortOrder: order++,
              },
            });
          } else {
            await tx.planLine.create({
              data: {
                planId: plan.id,
                kind: 'FUND_TRANSFER',
                label: key,
                amountCents: S(amount!),
                fundId: fundId(key),
                sortOrder: order++,
              },
            });
          }
        }
        for (const [fundName, cents] of Object.entries(grat?.split ?? {})) {
          await tx.planLine.create({
            data: {
              planId: plan.id,
              source: 'GRATIFICATION',
              kind: 'FUND_TRANSFER',
              label: `Gratificación → ${fundName}`,
              amountCents: cents,
              fundId: fundId(fundName),
              sortOrder: order++,
            },
          });
        }
      }
      // El seed hace cientos de consultas; con una base remota la transacción
      // tarda más que los 5 s por defecto de Prisma.
    },
    { timeout: 300_000, maxWait: 30_000 },
  );
}
