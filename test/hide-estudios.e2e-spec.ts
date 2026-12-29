import { readFileSync } from 'node:fs';
import { runSeed } from '../src/seed/seed.js';
import { createTestApp, loggedInClient, resetDb } from './helpers.js';

const SQL = readFileSync(
  'prisma/migrations/20261229240000_hide_estudios/migration.sql',
  'utf8',
);

describe('Migración: ocultar la meta y el fondo Estudios', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb(ctx.prisma);
    ctx.limiter.reset();
    await runSeed(ctx.prisma);
  });
  afterAll(async () => {
    await ctx.app.close();
  });

  const estudios = () =>
    ctx.prisma.fund.findFirstOrThrow({ where: { name: 'Estudios' } });

  it('con saldo 0: pasa los aportes que queden a Meta grande, quita la meta y oculta el fondo', async () => {
    const c = await loggedInClient(ctx.server, ctx.auth);
    const before = await ctx.prisma.planLine.aggregate({
      _sum: { amountCents: true },
      where: { plan: { status: 'DRAFT' }, kind: 'FUND_TRANSFER' },
    });
    await ctx.prisma.$executeRawUnsafe(SQL);

    const f = await estudios();
    expect(f.archived).toBe(true);
    expect(await ctx.prisma.goal.count({ where: { fundId: f.id } })).toBe(0);
    expect(await ctx.prisma.planLine.count({ where: { fundId: f.id } })).toBe(
      0,
    );
    // lo repartido no cambia: solo pasó a Meta grande
    const after = await ctx.prisma.planLine.aggregate({
      _sum: { amountCents: true },
      where: { plan: { status: 'DRAFT' }, kind: 'FUND_TRANSFER' },
    });
    expect(after._sum.amountCents).toBe(before._sum.amountCents);
    // ya no sale en Metas
    const funds = (await c.get('/funds')).body as { name: string }[];
    expect(funds.some((x) => x.name === 'Estudios')).toBe(false);
  });

  it('con saldo no oculta nada', async () => {
    const f = await estudios();
    await ctx.prisma.movement.create({
      data: {
        type: 'OPENING',
        occurredOn: new Date('2026-12-01T00:00:00Z'),
        amountCents: 5_000,
        toFundId: f.id,
      },
    });
    await ctx.prisma.$executeRawUnsafe(SQL);
    expect((await estudios()).archived).toBe(false);
  });

  it('si se repite no hace nada', async () => {
    await ctx.prisma.$executeRawUnsafe(SQL);
    const lines = await ctx.prisma.planLine.count();
    await ctx.prisma.$executeRawUnsafe(SQL);
    expect(await ctx.prisma.planLine.count()).toBe(lines);
  });

  it('en una base vacía no hace nada', async () => {
    await resetDb(ctx.prisma);
    await ctx.prisma.$executeRawUnsafe(SQL);
    expect(await ctx.prisma.fund.count()).toBe(0);
  });
});
