import { z } from 'zod';

const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const timestamp = z.string().datetime();
const cents = z.number().int().min(0).max(2_000_000_000);
const positiveCents = z.number().int().min(1).max(2_000_000_000);
const name = z.string().min(1).max(100);

export const BACKUP_VERSION = 1;
const LIMIT = 100_000;

export const backupSchema = z
  .object({
    version: z.literal(BACKUP_VERSION),
    exportedAt: timestamp,
    funds: z
      .array(
        z
          .object({
            id: uuid,
            name,
            kind: z.enum(['AVAILABLE', 'PERSONAL', 'SAVINGS', 'CTS']),
            sortOrder: z.number().int(),
            archived: z.boolean(),
            createdAt: timestamp,
          })
          .strict(),
      )
      .max(LIMIT),
    categories: z
      .array(
        z
          .object({
            id: uuid,
            name,
            sortOrder: z.number().int(),
            archived: z.boolean(),
          })
          .strict(),
      )
      .max(LIMIT),
    goals: z
      .array(
        z
          .object({
            id: uuid,
            fundId: uuid,
            name,
            targetCents: positiveCents,
            sortOrder: z.number().int(),
            achievedOn: date.nullable(),
            createdAt: timestamp,
          })
          .strict(),
      )
      .max(LIMIT),
    loans: z
      .array(
        z
          .object({
            id: uuid,
            name,
            principalCents: positiveCents,
            monthlyInterestBps: z.number().int().min(0).max(10_000),
            startedOn: date,
            createdAt: timestamp,
          })
          .strict(),
      )
      .max(LIMIT),
    plans: z
      .array(
        z
          .object({
            id: uuid,
            month: date,
            salaryCents: cents,
            gratificationCents: cents,
            status: z.enum(['DRAFT', 'CONFIRMED']),
            confirmedAt: timestamp.nullable(),
            actualSalaryCents: cents.nullable(),
            actualGratificationCents: cents.nullable(),
          })
          .strict(),
      )
      .max(LIMIT),
    planLines: z
      .array(
        z
          .object({
            id: uuid,
            planId: uuid,
            source: z.enum(['SALARY', 'GRATIFICATION']),
            kind: z.enum(['FIXED_EXPENSE', 'FUND_TRANSFER', 'LOAN_PAYMENT']),
            label: z.string().min(1).max(200),
            amountCents: positiveCents,
            confirmedCents: cents.nullable(),
            fundId: uuid.nullable(),
            categoryId: uuid.nullable(),
            sortOrder: z.number().int(),
          })
          .strict(),
      )
      .max(LIMIT),
    movements: z
      .array(
        z
          .object({
            id: uuid,
            type: z.enum([
              'OPENING',
              'INCOME',
              'EXPENSE',
              'TRANSFER',
              'LOAN_PAYMENT',
              'ADJUSTMENT',
            ]),
            occurredOn: date,
            amountCents: positiveCents,
            fromFundId: uuid.nullable(),
            toFundId: uuid.nullable(),
            categoryId: uuid.nullable(),
            loanId: uuid.nullable(),
            planId: uuid.nullable(),
            planLineId: uuid.nullable(),
            note: z.string().max(300).nullable(),
            createdAt: timestamp,
          })
          .strict(),
      )
      .max(LIMIT),
    // Opcional: los respaldos hechos antes de "Me deben" siguen siendo válidos.
    receivables: z
      .array(
        z
          .object({
            id: uuid,
            personName: z.string().min(1).max(60),
            amountCents: positiveCents,
            lentOn: date,
            note: z.string().max(300).nullable(),
            createdAt: timestamp,
            payments: z
              .array(
                z
                  .object({
                    id: uuid,
                    paidOn: date,
                    amountCents: positiveCents,
                    note: z.string().max(300).nullable(),
                    createdAt: timestamp,
                  })
                  .strict(),
              )
              .max(LIMIT),
          })
          .strict(),
      )
      .max(LIMIT)
      .default([]),
  })
  .strict();

export type Backup = z.infer<typeof backupSchema>;
