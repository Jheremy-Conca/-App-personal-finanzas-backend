-- Préstamo más rápido: cuota de S/ 380 (tomando S/ 30 de gastos personales) para terminar en julio de 2027.
-- Cambio de datos de una sola vez, solo en meses del plan que todavía no se cobraron (DRAFT):
--   dic 2026 a jun 2027: cuota 350 → 380 y gastos personales 217 → 187
--   jul 2027: última cuota de 340; los 10 que sobran van mitad a Emergencia y mitad a Tarjeta de video
--   ago y sep 2027: se quita la cuota (350 y 200) y ese dinero va mitad a Emergencia y mitad a Tarjeta de video
-- Cada mes se cambia solo si sigue con los montos originales (350 / 217 / 200): si ya los editaste, no se toca.
-- Si se repite, no hace nada.
DO $$
DECLARE
  emer uuid;
  tarj uuid;
  m record;
  loan_id uuid;
  loan_amount integer;
  loan_order integer;
  gp_id uuid;
  free integer;
  target uuid;
  part integer;
BEGIN
  SELECT id INTO emer FROM "Fund" WHERE name = 'Emergencia' AND NOT archived;
  SELECT id INTO tarj FROM "Fund" WHERE name = 'Tarjeta de video' AND NOT archived;
  IF emer IS NULL OR tarj IS NULL THEN
    RETURN;
  END IF;

  FOR m IN
    SELECT id, to_char(month, 'YYYY-MM') AS ym
    FROM "MonthlyPlan"
    WHERE status = 'DRAFT' AND month BETWEEN '2026-12-01' AND '2027-09-01'
    ORDER BY month
  LOOP
    SELECT id, "amountCents", "sortOrder" INTO loan_id, loan_amount, loan_order
      FROM "PlanLine"
      WHERE "planId" = m.id AND kind = 'LOAN_PAYMENT' AND source = 'SALARY'
      ORDER BY "sortOrder" LIMIT 1;
    CONTINUE WHEN loan_id IS NULL;
    free := 0;

    IF m.ym IN ('2026-12','2027-01','2027-02','2027-03','2027-04','2027-05','2027-06') THEN
      SELECT pl.id INTO gp_id
        FROM "PlanLine" pl JOIN "Fund" f ON f.id = pl."fundId"
        WHERE pl."planId" = m.id AND pl.kind = 'FUND_TRANSFER' AND pl.source = 'SALARY'
          AND f.kind = 'PERSONAL' AND pl."amountCents" = 21700
        LIMIT 1;
      IF loan_amount = 35000 AND gp_id IS NOT NULL THEN
        UPDATE "PlanLine" SET "amountCents" = 38000 WHERE id = loan_id;
        UPDATE "PlanLine" SET "amountCents" = 18700 WHERE id = gp_id;
      END IF;
    ELSIF m.ym = '2027-07' AND loan_amount = 35000 THEN
      UPDATE "PlanLine" SET "amountCents" = 34000 WHERE id = loan_id;
      free := 1000;
    ELSIF m.ym = '2027-08' AND loan_amount = 35000 THEN
      DELETE FROM "PlanLine" WHERE id = loan_id;
      free := 35000;
    ELSIF m.ym = '2027-09' AND loan_amount = 20000 THEN
      DELETE FROM "PlanLine" WHERE id = loan_id;
      free := 20000;
    END IF;

    IF free > 0 THEN
      FOR i IN 1..2 LOOP
        target := CASE WHEN i = 1 THEN emer ELSE tarj END;
        part := CASE WHEN i = 1 THEN free / 2 ELSE free - free / 2 END;
        UPDATE "PlanLine" SET "amountCents" = "amountCents" + part
          WHERE id = (
            SELECT id FROM "PlanLine"
            WHERE "planId" = m.id AND "fundId" = target
              AND kind = 'FUND_TRANSFER' AND source = 'SALARY'
            ORDER BY "sortOrder" LIMIT 1
          );
        IF NOT FOUND THEN
          INSERT INTO "PlanLine" (id, "planId", source, kind, label, "amountCents", "fundId", "sortOrder")
          VALUES (
            gen_random_uuid(), m.id, 'SALARY', 'FUND_TRANSFER',
            (SELECT name FROM "Fund" WHERE id = target), part, target, loan_order
          );
        END IF;
      END LOOP;
    END IF;
  END LOOP;
END $$;
