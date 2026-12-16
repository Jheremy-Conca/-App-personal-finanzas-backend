import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { type Db, fundBalances } from '../common/balances.js';
import {
  fromDbDate,
  isIsoDate,
  todayInLima,
  toDbDate,
} from '../common/dates.js';
import { Prisma } from '../generated/prisma/client.js';
import { LoansService } from '../loans/loans.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  CreateMovementDto,
  ListMovementsQuery,
  MovementDto,
  MovementListDto,
  UpdateMovementDto,
} from './movements.dto.js';
import { type MovementKind, shapeError } from './movement-rules.js';

export interface MovementInput {
  type: MovementKind;
  occurredOn: string;
  amountCents: number;
  fromFundId?: string | null;
  toFundId?: string | null;
  categoryId?: string | null;
  loanId?: string | null;
  planLineId?: string | null;
  planId?: string | null;
  note?: string | null;
}

const include = { fromFund: true, toFund: true, category: true } as const;
type MovementRow = Prisma.MovementGetPayload<{ include: typeof include }>;

export function toMovementView(m: MovementRow): MovementDto {
  return {
    id: m.id,
    type: m.type,
    occurredOn: fromDbDate(m.occurredOn),
    amountCents: m.amountCents,
    fromFund: m.fromFund ? { id: m.fromFund.id, name: m.fromFund.name } : null,
    toFund: m.toFund ? { id: m.toFund.id, name: m.toFund.name } : null,
    category: m.category ? { id: m.category.id, name: m.category.name } : null,
    loanId: m.loanId,
    note: m.note,
    createdAt: m.createdAt.toISOString(),
  };
}

@Injectable()
export class MovementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly loans: LoansService,
  ) {}

  create(dto: CreateMovementDto): Promise<MovementDto> {
    return this.prisma.$transaction(async (tx) => {
      const [created] = await this.insertMany(tx, [dto]);
      return toMovementView(created!);
    });
  }

  async update(id: string, dto: UpdateMovementDto): Promise<MovementDto> {
    return this.prisma.$transaction(async (tx) => {
      const old = await tx.movement.findUnique({ where: { id } });
      if (!old) throw new NotFoundException('Movimiento no encontrado');
      const next: MovementInput = {
        type: old.type,
        occurredOn: dto.occurredOn ?? fromDbDate(old.occurredOn),
        amountCents: dto.amountCents ?? old.amountCents,
        fromFundId: dto.fromFundId ?? old.fromFundId,
        toFundId: dto.toFundId ?? old.toFundId,
        categoryId: dto.categoryId ?? old.categoryId,
        loanId: old.loanId,
        planLineId: old.planLineId,
        planId: old.planId,
        note: dto.note ?? old.note,
      };
      await this.validateInput(tx, next);
      const fundIds = [
        old.fromFundId,
        old.toFundId,
        next.fromFundId,
        next.toFundId,
      ];
      await this.lockFunds(tx, fundIds);
      const updated = await tx.movement.update({
        where: { id },
        data: this.toData(next),
        include,
      });
      await this.assertInvariants(tx, fundIds, [old.loanId]);
      return toMovementView(updated);
    });
  }

  async remove(id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const old = await tx.movement.findUnique({ where: { id } });
      if (!old) throw new NotFoundException('Movimiento no encontrado');
      const fundIds = [old.fromFundId, old.toFundId];
      await this.lockFunds(tx, fundIds);
      await tx.movement.delete({ where: { id } });
      await this.assertInvariants(tx, fundIds, [old.loanId]);
    });
  }

  async get(id: string): Promise<MovementDto> {
    const m = await this.prisma.movement.findUnique({ where: { id }, include });
    if (!m) throw new NotFoundException('Movimiento no encontrado');
    return toMovementView(m);
  }

  async list(q: ListMovementsQuery): Promise<MovementListDto> {
    const where: Prisma.MovementWhereInput = {
      type: q.type,
      categoryId: q.categoryId,
      occurredOn: {
        gte: q.from ? this.dateOrFail(q.from) : undefined,
        lte: q.to ? this.dateOrFail(q.to) : undefined,
      },
      note: q.q ? { contains: q.q, mode: 'insensitive' } : undefined,
      OR: q.fundId
        ? [{ fromFundId: q.fundId }, { toFundId: q.fundId }]
        : undefined,
    };
    const page = q.page ?? 1;
    const limit = q.limit ?? 50;
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.movement.count({ where }),
      this.prisma.movement.findMany({
        where,
        include,
        orderBy: [{ occurredOn: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);
    return { total, page, limit, items: rows.map(toMovementView) };
  }

  // ───────────── uso interno (también lo usa el plan mensual) ─────────────

  /**
   * Inserta uno o varios movimientos DENTRO de la transacción dada y comprueba al final que
   * ningún fondo quede en negativo y que no se pague más de lo que se debe.
   */
  async insertMany(
    tx: Prisma.TransactionClient,
    inputs: MovementInput[],
  ): Promise<MovementRow[]> {
    const prepared: MovementInput[] = [];
    for (const input of inputs) {
      const item = { ...input };
      if (item.type === 'LOAN_PAYMENT' && !item.loanId) {
        const loan = await tx.loan.findFirst({ orderBy: { createdAt: 'asc' } });
        if (!loan)
          throw new BadRequestException('Aún no hay un préstamo registrado');
        item.loanId = loan.id;
      }
      await this.validateInput(tx, item);
      prepared.push(item);
    }
    const fundIds = prepared.flatMap((i) => [i.fromFundId, i.toFundId]);
    await this.lockFunds(tx, fundIds);
    const created: MovementRow[] = [];
    for (const item of prepared) {
      created.push(
        await tx.movement.create({ data: this.toData(item), include }),
      );
    }
    await this.assertInvariants(
      tx,
      fundIds,
      prepared.map((i) => i.loanId),
    );
    return created;
  }

  private toData(i: MovementInput): Prisma.MovementUncheckedCreateInput {
    return {
      type: i.type,
      occurredOn: toDbDate(i.occurredOn),
      amountCents: i.amountCents,
      fromFundId: i.fromFundId ?? null,
      toFundId: i.toFundId ?? null,
      categoryId: i.categoryId ?? null,
      loanId: i.loanId ?? null,
      planLineId: i.planLineId ?? null,
      planId: i.planId ?? null,
      note: i.note?.trim() || null,
    };
  }

  private dateOrFail(value: string): Date {
    if (!isIsoDate(value))
      throw new BadRequestException(`Fecha inválida: ${value}`);
    return toDbDate(value);
  }

  private async validateInput(tx: Db, input: MovementInput): Promise<void> {
    if (!isIsoDate(input.occurredOn))
      throw new BadRequestException('Fecha inválida');
    if (!Number.isInteger(input.amountCents) || input.amountCents <= 0) {
      throw new BadRequestException(
        'El monto debe ser un entero positivo en céntimos',
      );
    }
    const problem = shapeError(input);
    if (problem) throw new BadRequestException(problem);

    const fundIds = [input.fromFundId, input.toFundId].filter(
      (x): x is string => !!x,
    );
    if (fundIds.length > 0) {
      const found = await tx.fund.findMany({
        where: { id: { in: fundIds }, archived: false },
      });
      if (found.length !== new Set(fundIds).size)
        throw new BadRequestException('El fondo no existe o está archivado');
    }
    if (input.categoryId) {
      const cat = await tx.category.findFirst({
        where: { id: input.categoryId, archived: false },
      });
      if (!cat) throw new BadRequestException('La categoría no existe');
    }
    if (input.loanId) {
      const loan = await tx.loan.findUnique({ where: { id: input.loanId } });
      if (!loan) throw new BadRequestException('El préstamo no existe');
    }
  }

  /** Bloquea los fondos tocados (en orden fijo) para que dos operaciones no se pisen. */
  private async lockFunds(
    tx: Prisma.TransactionClient,
    ids: (string | null | undefined)[],
  ): Promise<void> {
    const unique = [...new Set(ids.filter((x): x is string => !!x))].sort();
    if (unique.length === 0) return;
    await tx.$queryRaw`SELECT id FROM "Fund" WHERE id = ANY(${unique}::uuid[]) ORDER BY id FOR UPDATE`;
  }

  private async assertInvariants(
    tx: Prisma.TransactionClient,
    fundIds: (string | null | undefined)[],
    loanIds: (string | null | undefined)[],
  ): Promise<void> {
    const unique = [...new Set(fundIds.filter((x): x is string => !!x))];
    if (unique.length > 0) {
      const balances = await fundBalances(tx, unique);
      const negative = [...balances].find(([, cents]) => cents < 0);
      if (negative) {
        const fund = await tx.fund.findUniqueOrThrow({
          where: { id: negative[0] },
        });
        throw new ConflictException(`Saldo insuficiente en "${fund.name}"`);
      }
    }
    for (const loanId of new Set(loanIds.filter((x): x is string => !!x))) {
      const last = await tx.movement.findFirst({
        where: { loanId, type: 'LOAN_PAYMENT' },
        orderBy: { occurredOn: 'desc' },
      });
      const today = todayInLima();
      const asOf =
        last && fromDbDate(last.occurredOn) > today
          ? fromDbDate(last.occurredOn)
          : today;
      if ((await this.loans.debtWithin(tx, loanId, asOf)) < 0) {
        throw new ConflictException(
          'El pago supera lo que se debe del préstamo',
        );
      }
    }
  }
}
