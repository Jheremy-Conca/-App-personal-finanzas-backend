import request from 'supertest';
import { PlansService } from '../src/plans/plans.service.js';
import { runSeed } from '../src/seed/seed.js';
import { createTestApp, loggedInClient, resetDb } from './helpers.js';

describe('Me deben, corregir préstamo y diciembre 2026 (e2e)', () => {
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

  it('exige sesión', async () => {
    await request(ctx.server).get('/receivables').expect(401);
    await request(ctx.server).patch('/loan').send({ name: 'x' }).expect(401);
  });

  describe('Me deben', () => {
    it('anota, cobra por partes, no deja pasarse y no toca los saldos', async () => {
      const c = await loggedInClient(ctx.server, ctx.auth);
      const before = (await c.get('/summary')).body.spendable.monthCents;

      const created = await c
        .post('/receivables', {
          personName: '  Carlos   Pérez ',
          amountCents: 10_000,
          lentOn: '2026-12-20',
          note: 'almuerzo y pasajes',
        })
        .expect(201);
      expect(created.body.personName).toBe('Carlos Pérez');
      expect(created.body.pendingCents).toBe(10_000);
      const id = created.body.id as string;

      // no cambia lo que puedes gastar
      expect((await c.get('/summary')).body.spendable.monthCents).toBe(before);

      const p1 = await c
        .post(`/receivables/${id}/payments`, {
          amountCents: 4_000,
          paidOn: '2026-12-25',
        })
        .expect(201);
      expect(p1.body.pendingCents).toBe(6_000);
      expect(p1.body.settled).toBe(false);

      const over = await c
        .post(`/receivables/${id}/payments`, {
          amountCents: 6_001,
          paidOn: '2026-12-26',
        })
        .expect(400);
      expect(over.body.message).toContain('Solo te faltan');

      const done = await c
        .post(`/receivables/${id}/payments`, {
          amountCents: 6_000,
          paidOn: '2026-12-27',
        })
        .expect(201);
      expect(done.body.settled).toBe(true);
      await c
        .post(`/receivables/${id}/payments`, {
          amountCents: 1,
          paidOn: '2026-12-28',
        })
        .expect(400);

      const list = (await c.get('/receivables').expect(200)).body;
      expect(list.totalPendingCents).toBe(0);
      expect(list.items).toHaveLength(1);
    });

    it('lista primero a los que deben y suma el total pendiente', async () => {
      const c = await loggedInClient(ctx.server, ctx.auth);
      const a = (
        await c
          .post('/receivables', {
            personName: 'Ana',
            amountCents: 5_000,
            lentOn: '2026-12-01',
          })
          .expect(201)
      ).body;
      await c
        .post('/receivables', {
          personName: 'Luis',
          amountCents: 3_000,
          lentOn: '2026-12-10',
        })
        .expect(201);
      await c
        .post(`/receivables/${a.id}/payments`, {
          amountCents: 5_000,
          paidOn: '2026-12-11',
        })
        .expect(201);
      const list = (await c.get('/receivables')).body;
      expect(
        list.items.map((i: { personName: string }) => i.personName),
      ).toEqual(['Luis', 'Ana']);
      expect(list.totalPendingCents).toBe(3_000);
    });

    it('valida datos, corrige y borra', async () => {
      const c = await loggedInClient(ctx.server, ctx.auth);
      await c
        .post('/receivables', {
          personName: '   ',
          amountCents: 100,
          lentOn: '2026-12-01',
        })
        .expect(400);
      await c
        .post('/receivables', {
          personName: 'Ana',
          amountCents: 0,
          lentOn: '2026-12-01',
        })
        .expect(400);
      await c
        .post('/receivables', {
          personName: 'Ana',
          amountCents: 100,
          lentOn: '2026-13-45',
        })
        .expect(400);

      const r = (
        await c
          .post('/receivables', {
            personName: 'Ana',
            amountCents: 5_000,
            lentOn: '2026-12-01',
            note: 'x',
          })
          .expect(201)
      ).body;
      const paid = (
        await c
          .post(`/receivables/${r.id}/payments`, {
            amountCents: 2_000,
            paidOn: '2026-12-05',
          })
          .expect(201)
      ).body;

      // no se puede dejar el monto por debajo de lo ya devuelto
      await c.patch(`/receivables/${r.id}`, { amountCents: 1_999 }).expect(400);
      const fixed = await c
        .patch(`/receivables/${r.id}`, {
          personName: 'Ana María',
          amountCents: 6_000,
          note: '',
        })
        .expect(200);
      expect(fixed.body.personName).toBe('Ana María');
      expect(fixed.body.pendingCents).toBe(4_000);
      expect(fixed.body.note).toBeNull();

      // quitar un pago anotado por error
      const back = await c
        .del(`/receivables/${r.id}/payments/${paid.payments[0].id}`)
        .expect(200);
      expect(back.body.pendingCents).toBe(6_000);
      await c
        .del(`/receivables/${r.id}/payments/${paid.payments[0].id}`)
        .expect(404);

      await c.del(`/receivables/${r.id}`).expect(204);
      await c.del(`/receivables/${r.id}`).expect(404);
      expect((await c.get('/receivables')).body.items).toHaveLength(0);
    });

    it('viaja en el respaldo y se restaura', async () => {
      const c = await loggedInClient(ctx.server, ctx.auth);
      const r = (
        await c
          .post('/receivables', {
            personName: 'Carlos',
            amountCents: 7_500,
            lentOn: '2026-12-20',
          })
          .expect(201)
      ).body;
      await c
        .post(`/receivables/${r.id}/payments`, {
          amountCents: 2_500,
          paidOn: '2026-12-22',
        })
        .expect(201);
      const backup = (await c.get('/export/json').expect(200)).body;
      expect(backup.receivables).toHaveLength(1);
      await c.del(`/receivables/${r.id}`).expect(204);

      const out = (
        await c
          .post('/import/json', { confirm: 'RESTAURAR', backup })
          .expect(200)
      ).body;
      expect(out.receivables).toBe(1);
      const list = (await c.get('/receivables')).body;
      expect(list.totalPendingCents).toBe(5_000);

      // un respaldo viejo (sin "Me deben") sigue siendo válido
      const old = { ...backup } as Record<string, unknown>;
      delete old.receivables;
      await c
        .post('/import/json', { confirm: 'RESTAURAR', backup: old })
        .expect(200);
      expect((await c.get('/receivables')).body.items).toHaveLength(0);
    });
  });

  describe('Corregir préstamo', () => {
    it('deja la deuda en lo que escribes, sin borrar pagos', async () => {
      const c = await loggedInClient(ctx.server, ctx.auth);
      const loan0 = (await c.get('/loan').expect(200)).body;
      expect(loan0.debtCents).toBe(300_000);
      const funds = (await c.get('/funds')).body as {
        id: string;
        kind: string;
      }[];
      const disponible = funds.find((f) => f.kind === 'AVAILABLE')!;
      await c
        .post('/movements', {
          type: 'INCOME',
          occurredOn: '2026-12-17',
          amountCents: 50_000,
          toFundId: disponible.id,
        })
        .expect(201);
      await c
        .post('/movements', {
          type: 'LOAN_PAYMENT',
          occurredOn: '2026-12-18',
          amountCents: 20_000,
          fromFundId: disponible.id,
        })
        .expect(201);
      expect((await c.get('/loan')).body.debtCents).toBe(280_000);

      const fixed = (
        await c.patch('/loan', { currentDebtCents: 300_000 }).expect(200)
      ).body;
      expect(fixed.debtCents).toBe(300_000);
      expect(fixed.principalCents).toBe(320_000);
      expect(fixed.payments).toHaveLength(1);
      expect(fixed.paidCents).toBe(20_000);

      const renamed = (
        await c
          .patch('/loan', {
            name: ' Préstamo  banco ',
            startedOn: '2026-12-01',
          })
          .expect(200)
      ).body;
      expect(renamed.name).toBe('Préstamo banco');
      expect(renamed.startedOn).toBe('2026-12-01');
      expect(renamed.debtCents).toBe(300_000);
    });

    it('rechaza lo imposible', async () => {
      const c = await loggedInClient(ctx.server, ctx.auth);
      // deuda 0 sin pagos dejaría un préstamo de S/ 0
      const bad = await c.patch('/loan', { currentDebtCents: 0 }).expect(400);
      expect(bad.body.message).toContain('no se puede');
      await c.patch('/loan', { currentDebtCents: -5 }).expect(400);
      await c.patch('/loan', { name: '   ' }).expect(400);
      await c.patch('/loan', { startedOn: '2026-02-31' }).expect(400);
    });
  });

  describe('Diciembre de 2026', () => {
    it('se crea pendiente, con el reparto de octubre, una sola vez', async () => {
      const plans = ctx.app.get(PlansService);
      const c = await loggedInClient(ctx.server, ctx.auth);
      expect(await plans.ensureDecember2026()).toBe(true);
      expect(await plans.ensureDecember2026()).toBe(false);

      const dec = (await c.get('/plans/2026-12').expect(200)).body;
      expect(dec.status).toBe('DRAFT');
      expect(dec.salaryCents).toBe(143_000);
      const oct = (await c.get('/plans/2027-10').expect(200)).body;
      expect(dec.lines).toHaveLength(oct.lines.length);

      // ahora es el próximo paso de Inicio (antes que enero de 2027)
      const next = (await c.get('/summary')).body.nextStep;
      expect(next.month).toBe('2026-12');
      expect(next.expectedSalaryCents).toBe(143_000);
    });

    it('al cobrarlo, reparte como un mes normal', async () => {
      const plans = ctx.app.get(PlansService);
      const c = await loggedInClient(ctx.server, ctx.auth);
      await plans.ensureDecember2026();
      const res = await c
        .post('/plans/2026-12/confirm', { payDate: '2026-12-30' })
        .expect(200);
      expect(res.body).toBeDefined();
      expect((await c.get('/plans/2026-12')).body.status).toBe('CONFIRMED');
      // vuelve a estar pendiente solo enero de 2027
      expect((await c.get('/summary')).body.nextStep.month).toBe('2027-01');
      // y no se vuelve a crear
      expect(await plans.ensureDecember2026()).toBe(false);
    });

    it('sin plan modelo de octubre no inventa nada', async () => {
      await ctx.prisma.planLine.deleteMany();
      await ctx.prisma.monthlyPlan.deleteMany();
      expect(await ctx.app.get(PlansService).ensureDecember2026()).toBe(false);
    });
  });
});
