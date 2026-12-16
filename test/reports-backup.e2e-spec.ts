import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { PlansService } from '../src/plans/plans.service.js';
import { runSeed } from '../src/seed/seed.js';
import { createTestApp, loggedInClient, resetDb } from './helpers.js';

type Client = Awaited<ReturnType<typeof loggedInClient>>;

describe('Reportes, exportar y restaurar (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>;
  let c: Client;
  let funds: Record<string, string>;
  let cats: Record<string, string>;

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  beforeEach(async () => {
    await resetDb(ctx.prisma);
    ctx.limiter.reset();
    await runSeed(ctx.prisma);
    c = await loggedInClient(ctx.server, ctx.auth);
    funds = Object.fromEntries(
      ((await c.get('/funds')).body as { id: string; name: string }[]).map(
        (f) => [f.name, f.id],
      ),
    );
    cats = Object.fromEntries(
      ((await c.get('/categories')).body as { id: string; name: string }[]).map(
        (x) => [x.name, x.id],
      ),
    );
  });
  afterAll(async () => {
    await ctx.app.close();
  });

  const expense = (
    amountCents: number,
    occurredOn: string,
    category: string,
    note?: string,
  ) =>
    c
      .post('/movements', {
        type: 'EXPENSE',
        occurredOn,
        amountCents,
        fromFundId: funds['Disponible'],
        categoryId: cats[category],
        note,
      })
      .expect(201);

  describe('reportes', () => {
    it('exigen sesión', async () => {
      await request(ctx.server)
        .get('/reports/spending-by-category?from=2027-01-01&to=2027-01-31')
        .expect(401);
      await request(ctx.server).get('/reports/savings-evolution').expect(401);
    });

    it('gastos por categoría: solo gastos reales, dentro del rango, con porcentajes', async () => {
      await c
        .post('/movements', {
          type: 'INCOME',
          occurredOn: '2026-12-20',
          amountCents: 100_000,
          toFundId: funds['Disponible'],
        })
        .expect(201);
      await expense(3000, '2026-12-20', 'Comida');
      await expense(1000, '2026-12-21', 'Comida');
      await expense(1000, '2026-12-22', 'Transporte');
      await expense(9999, '2027-01-05', 'Ocio'); // fuera del rango
      await c
        .post('/movements', {
          type: 'TRANSFER',
          occurredOn: '2026-12-22',
          amountCents: 5000,
          fromFundId: funds['Disponible'],
          toFundId: funds['Emergencia'],
        })
        .expect(201); // no es gasto
      await c
        .post('/movements', {
          type: 'LOAN_PAYMENT',
          occurredOn: '2026-12-22',
          amountCents: 5000,
          fromFundId: funds['Disponible'],
        })
        .expect(201); // no es gasto
      const r = (
        await c
          .get('/reports/spending-by-category?from=2026-12-01&to=2026-12-31')
          .expect(200)
      ).body;
      expect(r.totalCents).toBe(5000);
      expect(r.items).toEqual([
        {
          categoryId: cats['Comida'],
          name: 'Comida',
          totalCents: 4000,
          percent: 80,
        },
        {
          categoryId: cats['Transporte'],
          name: 'Transporte',
          totalCents: 1000,
          percent: 20,
        },
      ]);
      expect(
        (
          await c.get(
            '/reports/spending-by-category?from=2030-01-01&to=2030-01-31',
          )
        ).body,
      ).toMatchObject({ totalCents: 0, items: [] });
      await c
        .get('/reports/spending-by-category?from=2027-02-01&to=2027-01-01')
        .expect(400);
      await c.get('/reports/spending-by-category?from=ayer&to=hoy').expect(400);
    });

    it('evolución del ahorro: saldo al cierre de cada mes', async () => {
      const plans = ctx.app.get(PlansService);
      await plans.confirm('2027-01-01', { payDate: '2027-01-16' });
      await plans.confirm('2027-02-01', { payDate: '2027-02-16' });
      const r = (
        await c
          .get('/reports/savings-evolution?from=2026-12&to=2027-02')
          .expect(200)
      ).body;
      expect(r.months).toEqual(['2026-12', '2027-01', '2027-02']);
      // diciembre: 1100 + 300 + 120 = 1520 · cada mes entran 300 + 200 + 100 = 600
      expect(r.totalCents).toEqual([152_000, 212_000, 272_000]);
      const emergencia = r.funds.find(
        (f: { name: string }) => f.name === 'Emergencia',
      );
      expect(emergencia.balancesCents).toEqual([110_000, 140_000, 170_000]);
      expect(
        r.funds.some((f: { name: string }) => f.name === 'Disponible'),
      ).toBe(false); // solo fondos de ahorro
      await c
        .get('/reports/savings-evolution?from=2027-03&to=2027-01')
        .expect(400);
    });
  });

  describe('exportar', () => {
    it('exigen sesión y rechazan datasets desconocidos', async () => {
      await request(ctx.server).get('/export/json').expect(401);
      await request(ctx.server).get('/export/csv/movimientos').expect(401);
      await c.get('/export/csv/secretos').expect(400);
    });

    it('el JSON trae todo, es descargable y NO incluye usuario ni contraseña', async () => {
      const res = await c.get('/export/json').expect(200);
      expect(res.headers['content-disposition']).toMatch(
        /attachment; filename="finanzas-respaldo-\d{4}-\d{2}-\d{2}\.json"/,
      );
      const text = res.text;
      expect(text).not.toMatch(/argon2|passwordHash|tester|tokenHash|csrf/i);
      const b = JSON.parse(text);
      expect(b).toMatchObject({ version: 1 });
      expect(b.funds).toHaveLength(9);
      expect(b.plans).toHaveLength(12);
      expect(b.movements).toHaveLength(4); // saldos iniciales
    });

    it('CSV de movimientos: BOM, soles con 2 decimales, y texto peligroso neutralizado', async () => {
      await expense(
        1250,
        '2026-12-20',
        'Comida',
        '=HYPERLINK("http://malo.example","clic")',
      );
      await expense(5, '2026-12-21', 'Otros', 'con, coma');
      const res = await c.get('/export/csv/movimientos').expect(200);
      expect(res.headers['content-type']).toMatch(/text\/csv/);
      expect(res.headers['content-disposition']).toMatch(/\.csv"/);
      const csv = res.text;
      expect(csv.charCodeAt(0)).toBe(0xfeff);
      expect(csv).toContain('fecha,tipo,monto_soles,monto_centimos');
      expect(csv).toContain('12.50,1250');
      expect(csv).toContain('0.05,5');
      expect(csv).toContain(`'=HYPERLINK`); // sin apóstrofo, Excel lo ejecutaría
      expect(csv).not.toMatch(/,=HYPERLINK/);
      expect(csv).toContain('"con, coma"');
    });

    it('CSV de fondos, metas, plan y préstamo', async () => {
      const fondos = (await c.get('/export/csv/fondos')).text;
      expect(fondos).toContain('Emergencia,SAVINGS,1100.00,110000');
      expect((await c.get('/export/csv/metas')).text).toContain(
        'Emergencia,Emergencia,2500.00,1100.00,44',
      );
      expect((await c.get('/export/csv/plan')).text).toContain(
        '2027-01,DRAFT,SALARY,FIXED_EXPENSE,Servicios,Servicios,100.00,',
      );
      expect((await c.get('/export/csv/prestamo')).text).toContain(
        'fecha,monto_soles,monto_centimos,nota',
      );
    });
  });

  describe('restaurar', () => {
    const snapshot = async () => {
      const b =
        (await c.get('/export/json')).body ??
        JSON.parse((await c.get('/export/json')).text);
      const { exportedAt: _ignored, ...rest } = b as Record<string, unknown>;
      return rest;
    };
    const restore = (backup: unknown, confirm = 'RESTAURAR') =>
      c.post('/import/json', { confirm, backup });

    it('ida y vuelta: lo que borras o cambias después vuelve exactamente igual', async () => {
      const plans = ctx.app.get(PlansService);
      await plans.confirm('2027-01-01', { payDate: '2027-01-16' });
      await expense(2500, '2027-01-20', 'Comida', 'antes del respaldo');
      const res = await c.get('/export/json');
      const backup = JSON.parse(res.text);
      const before = await snapshot();
      const balancesBefore = (await c.get('/funds')).body;

      // después del respaldo: cambias cosas
      await plans.confirm('2027-02-01', { payDate: '2027-02-16' });
      await expense(999, '2027-02-20', 'Ocio', 'después del respaldo');
      await c
        .patch(
          `/movements/${(await c.get('/movements?q=antes')).body.items[0].id}`,
          { amountCents: 100 },
        )
        .expect(200);
      expect(await snapshot()).not.toEqual(before);

      const out = (await restore(backup).expect(200)).body;
      expect(out).toMatchObject({
        funds: 9,
        plans: 12,
        movements: backup.movements.length,
      });
      expect(await snapshot()).toEqual(before);
      expect((await c.get('/funds')).body).toEqual(balancesBefore);
      // la sesión sigue activa y la app sigue funcionando
      await c.get('/auth/me').expect(200);
      await expense(100, '2027-03-01', 'Comida');
    });

    it('exige la confirmación explícita', async () => {
      const backup = JSON.parse((await c.get('/export/json')).text);
      await restore(backup, 'si').expect(400);
      await c.post('/import/json', { backup }).expect(400);
      await request(ctx.server)
        .post('/import/json')
        .send({ confirm: 'RESTAURAR', backup })
        .expect(401);
    });

    it('un archivo inválido se rechaza y NO borra nada', async () => {
      const before = await snapshot();
      const good = JSON.parse((await c.get('/export/json')).text);
      const bad: Record<string, unknown>[] = [
        { hola: 'mundo' },
        { ...good, version: 99 },
        { ...good, extra: 1 },
        { ...good, movements: [{ ...good.movements[0], amountCents: 12.5 }] },
        { ...good, movements: [{ ...good.movements[0], amountCents: -1 }] },
        {
          ...good,
          movements: [{ ...good.movements[0], toFundId: randomUUID() }],
        }, // fondo que no existe
        { ...good, movements: [{ ...good.movements[0], type: 'EXPENSE' }] }, // forma inválida
        { ...good, funds: [...good.funds, good.funds[0]] }, // repetido
        {
          ...good,
          movements: [{ ...good.movements[0], note: 'x'.repeat(301) }],
        },
      ];
      for (const b of bad) await restore(b).expect(400);
      expect(await snapshot()).toEqual(before);
    });

    it('un respaldo que deja un fondo en negativo se rechaza (409) sin tocar nada', async () => {
      const before = await snapshot();
      const good = JSON.parse((await c.get('/export/json')).text);
      const bad = {
        ...good,
        movements: [
          {
            ...good.movements[0],
            type: 'EXPENSE',
            toFundId: null,
            fromFundId: good.funds[0].id,
            categoryId: good.categories[0].id,
          },
        ],
      };
      await restore(bad).expect(409);
      expect(await snapshot()).toEqual(before);
    });

    it('acepta respaldos grandes (más de 100 kb)', async () => {
      const good = JSON.parse((await c.get('/export/json')).text);
      const big = {
        ...good,
        movements: [
          ...good.movements,
          ...Array.from({ length: 900 }, (_, i) => ({
            id: randomUUID(),
            type: 'INCOME',
            occurredOn: '2027-01-01',
            amountCents: 100 + i,
            fromFundId: null,
            toFundId: good.funds[0].id,
            categoryId: null,
            loanId: null,
            planId: null,
            planLineId: null,
            note: `ingreso de prueba número ${i}`,
            createdAt: new Date().toISOString(),
          })),
        ],
      };
      expect(JSON.stringify(big).length).toBeGreaterThan(200_000);
      await restore(big).expect(200);
      expect(await ctx.prisma.movement.count()).toBe(
        good.movements.length + 900,
      );
    });
  });
});
