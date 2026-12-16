import type { Prisma, PrismaClient } from '../generated/prisma/client.js';

export type Db = PrismaClient | Prisma.TransactionClient;

/**
 * Saldo de cada fondo = Σ lo que entra − Σ lo que sale.
 * Es la ÚNICA forma de obtener un saldo: no existe columna de saldo que editar.
 */
export async function fundBalances(
  db: Db,
  fundIds?: string[],
): Promise<Map<string, number>> {
  const [incoming, outgoing] = await Promise.all([
    db.movement.groupBy({
      by: ['toFundId'],
      _sum: { amountCents: true },
      where: { toFundId: fundIds ? { in: fundIds } : { not: null } },
    }),
    db.movement.groupBy({
      by: ['fromFundId'],
      _sum: { amountCents: true },
      where: { fromFundId: fundIds ? { in: fundIds } : { not: null } },
    }),
  ]);
  const balances = new Map<string, number>(fundIds?.map((id) => [id, 0]));
  for (const row of incoming) {
    if (row.toFundId)
      balances.set(
        row.toFundId,
        (balances.get(row.toFundId) ?? 0) + (row._sum.amountCents ?? 0),
      );
  }
  for (const row of outgoing) {
    if (row.fromFundId)
      balances.set(
        row.fromFundId,
        (balances.get(row.fromFundId) ?? 0) - (row._sum.amountCents ?? 0),
      );
  }
  return balances;
}
