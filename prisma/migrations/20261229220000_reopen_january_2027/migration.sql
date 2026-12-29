-- Enero 2027 salió "Confirmado" sin que se hubiera cobrado. Cambio de datos de una sola vez:
--   1. Se borran los movimientos que generó esa confirmación.
--   2. Para que ningún saldo ni la deuda del préstamo cambien, se registra un ajuste por fondo
--      y se baja el monto original del préstamo en lo que ya no se cuenta como pagado.
--   3. El mes vuelve a "Planeado" (los montos del plan no se pierden) y recibe el plan nuevo:
--      cuota 350 → 380 y gastos personales 217 → 187, solo si siguen con el monto original.
-- Si enero no está confirmado (o no existe), no hace nada: se puede repetir sin problema.
DO $$
DECLARE
  pid uuid;
  r record;
  loan_paid integer;
  loan_id uuid;
  loan_line uuid;
  gp_line uuid;
BEGIN
  SELECT id INTO pid FROM "MonthlyPlan" WHERE month = '2027-01-01' AND status = 'CONFIRMED';
  IF pid IS NULL THEN
    RETURN;
  END IF;

  -- 2a. Un ajuste por fondo con lo que esos movimientos le sumaban o restaban
  FOR r IN
    SELECT fund_id, SUM(delta) AS net
    FROM (
      SELECT "toFundId" AS fund_id, "amountCents" AS delta
        FROM "Movement" WHERE "planId" = pid AND "toFundId" IS NOT NULL
      UNION ALL
      SELECT "fromFundId", -"amountCents"
        FROM "Movement" WHERE "planId" = pid AND "fromFundId" IS NOT NULL
    ) x
    GROUP BY fund_id
    HAVING SUM(delta) <> 0
  LOOP
    INSERT INTO "Movement" (id, type, "occurredOn", "amountCents", "fromFundId", "toFundId", note, "createdAt", "updatedAt")
    VALUES (
      gen_random_uuid(), 'ADJUSTMENT', (now() AT TIME ZONE 'America/Lima')::date, abs(r.net)::integer,
      CASE WHEN r.net < 0 THEN r.fund_id END,
      CASE WHEN r.net > 0 THEN r.fund_id END,
      'Se anula la confirmación de enero 2027 (no se cobró): el saldo se mantiene', now(), now()
    );
  END LOOP;

  -- 2b. La deuda del préstamo se mantiene: lo que esa confirmación contaba como pagado (solo si su fecha
  --     ya pasó; los pagos con fecha futura todavía no bajan la deuda) deja de sumar
  SELECT COALESCE(SUM("amountCents"), 0) INTO loan_paid
    FROM "Movement"
    WHERE "planId" = pid AND type = 'LOAN_PAYMENT'
      AND "occurredOn" <= (now() AT TIME ZONE 'America/Lima')::date;
  IF loan_paid > 0 THEN
    SELECT id INTO loan_id FROM "Loan" ORDER BY "createdAt" LIMIT 1;
    IF loan_id IS NOT NULL THEN
      UPDATE "Loan" SET "principalCents" = "principalCents" - loan_paid
        WHERE id = loan_id AND "principalCents" - loan_paid >= 1;
    END IF;
  END IF;

  -- 1. Quitar los movimientos de la confirmación y dejar el mes como planeado
  DELETE FROM "Movement" WHERE "planId" = pid;
  UPDATE "PlanLine" SET "confirmedCents" = NULL WHERE "planId" = pid;
  UPDATE "MonthlyPlan"
    SET status = 'DRAFT', "confirmedAt" = NULL, "actualSalaryCents" = NULL, "actualGratificationCents" = NULL
    WHERE id = pid;

  -- 3. Plan nuevo (préstamo 380 y gastos personales 187), solo con los montos originales
  SELECT id INTO loan_line FROM "PlanLine"
    WHERE "planId" = pid AND kind = 'LOAN_PAYMENT' AND source = 'SALARY' AND "amountCents" = 35000
    ORDER BY "sortOrder" LIMIT 1;
  SELECT pl.id INTO gp_line
    FROM "PlanLine" pl JOIN "Fund" f ON f.id = pl."fundId"
    WHERE pl."planId" = pid AND pl.kind = 'FUND_TRANSFER' AND pl.source = 'SALARY'
      AND f.kind = 'PERSONAL' AND pl."amountCents" = 21700
    LIMIT 1;
  IF loan_line IS NOT NULL AND gp_line IS NOT NULL THEN
    UPDATE "PlanLine" SET "amountCents" = 38000 WHERE id = loan_line;
    UPDATE "PlanLine" SET "amountCents" = 18700 WHERE id = gp_line;
  END IF;
END $$;
