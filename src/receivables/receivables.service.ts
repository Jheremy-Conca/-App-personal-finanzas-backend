import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  Receivable,
  ReceivablePayment,
} from '../generated/prisma/client.js';
import { fromDbDate, isIsoDate, toDbDate } from '../common/dates.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  CreateReceivableDto,
  CreateReceivablePaymentDto,
  ReceivableDto,
  ReceivablesDto,
  UpdateReceivableDto,
} from './receivables.dto.js';

type Row = Receivable & { payments: ReceivablePayment[] };

const formatSoles = (cents: number): string =>
  `S/ ${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const cleanName = (s: string): string => s.trim().replace(/\s+/g, ' ');

function toDto(r: Row): ReceivableDto {
  const paidCents = r.payments.reduce((s, p) => s + p.amountCents, 0);
  const pendingCents = r.amountCents - paidCents;
  return {
    id: r.id,
    personName: r.personName,
    amountCents: r.amountCents,
    lentOn: fromDbDate(r.lentOn),
    note: r.note,
    paidCents,
    pendingCents,
    settled: pendingCents <= 0,
    payments: [...r.payments]
      .sort(
        (a, b) =>
          b.paidOn.getTime() - a.paidOn.getTime() ||
          b.createdAt.getTime() - a.createdAt.getTime(),
      )
      .map((p) => ({
        id: p.id,
        paidOn: fromDbDate(p.paidOn),
        amountCents: p.amountCents,
        note: p.note,
      })),
  };
}

/** "Me deben": lista aparte de lo que prestaste. No mueve fondos ni cuenta en "Puedes gastar". */
@Injectable()
export class ReceivablesService {
  constructor(private readonly prisma: PrismaService) {}

  private checkDate(value: string): void {
    if (!isIsoDate(value)) throw new BadRequestException('Fecha inválida');
  }

  private async find(id: string): Promise<Row> {
    const row = await this.prisma.receivable.findUnique({
      where: { id },
      include: { payments: true },
    });
    if (!row) throw new NotFoundException('No se encontró ese préstamo');
    return row;
  }

  async list(): Promise<ReceivablesDto> {
    const rows = await this.prisma.receivable.findMany({
      include: { payments: true },
      orderBy: [{ lentOn: 'desc' }, { createdAt: 'desc' }],
    });
    const items = rows.map(toDto);
    // Primero los que todavía deben; los ya cobrados al final.
    items.sort((a, b) => Number(a.settled) - Number(b.settled));
    return {
      totalPendingCents: items.reduce(
        (s, i) => s + Math.max(0, i.pendingCents),
        0,
      ),
      items,
    };
  }

  async create(dto: CreateReceivableDto): Promise<ReceivableDto> {
    this.checkDate(dto.lentOn);
    const name = cleanName(dto.personName);
    if (!name) throw new BadRequestException('Escribe el nombre de la persona');
    const row = await this.prisma.receivable.create({
      data: {
        personName: name,
        amountCents: dto.amountCents,
        lentOn: toDbDate(dto.lentOn),
        note: dto.note?.trim() || null,
      },
      include: { payments: true },
    });
    return toDto(row);
  }

  async update(id: string, dto: UpdateReceivableDto): Promise<ReceivableDto> {
    const current = await this.find(id);
    if (dto.lentOn !== undefined) this.checkDate(dto.lentOn);
    const paid = current.payments.reduce((s, p) => s + p.amountCents, 0);
    if (dto.amountCents !== undefined && dto.amountCents < paid)
      throw new BadRequestException(
        `Ya te devolvieron ${formatSoles(paid)}; el monto prestado no puede ser menor`,
      );
    const name =
      dto.personName === undefined ? undefined : cleanName(dto.personName);
    if (name === '')
      throw new BadRequestException('Escribe el nombre de la persona');
    const row = await this.prisma.receivable.update({
      where: { id },
      data: {
        ...(name !== undefined ? { personName: name } : {}),
        ...(dto.amountCents !== undefined
          ? { amountCents: dto.amountCents }
          : {}),
        ...(dto.lentOn !== undefined ? { lentOn: toDbDate(dto.lentOn) } : {}),
        ...(dto.note !== undefined ? { note: dto.note.trim() || null } : {}),
      },
      include: { payments: true },
    });
    return toDto(row);
  }

  async remove(id: string): Promise<void> {
    await this.find(id);
    await this.prisma.receivable.delete({ where: { id } });
  }

  async addPayment(
    id: string,
    dto: CreateReceivablePaymentDto,
  ): Promise<ReceivableDto> {
    this.checkDate(dto.paidOn);
    // Transacción: dos pagos a la vez no pueden pasarse de lo que se debe.
    await this.prisma.$transaction(async (tx) => {
      const row = await tx.receivable.findUnique({
        where: { id },
        include: { payments: true },
      });
      if (!row) throw new NotFoundException('No se encontró ese préstamo');
      const pending =
        row.amountCents - row.payments.reduce((s, p) => s + p.amountCents, 0);
      if (dto.amountCents > pending)
        throw new BadRequestException(
          pending > 0
            ? `Solo te faltan ${formatSoles(pending)} por cobrar`
            : 'Esta persona ya te pagó todo',
        );
      await tx.receivablePayment.create({
        data: {
          receivableId: id,
          amountCents: dto.amountCents,
          paidOn: toDbDate(dto.paidOn),
          note: dto.note?.trim() || null,
        },
      });
    });
    return toDto(await this.find(id));
  }

  async removePayment(id: string, paymentId: string): Promise<ReceivableDto> {
    const row = await this.find(id);
    if (!row.payments.some((p) => p.id === paymentId))
      throw new NotFoundException('No se encontró ese pago');
    await this.prisma.receivablePayment.delete({ where: { id: paymentId } });
    return toDto(await this.find(id));
  }
}
