-- El sueldo de diciembre de 2026 se reparte igual que enero de 2027 (préstamo, Emergencia,
-- Tarjeta de video y gastos personales). Los gastos fijos de diciembre no se tocan.
-- Cambio de datos de una sola vez; solo si diciembre sigue pendiente (DRAFT) y existe enero.
DO $$
DECLARE
  dec_id uuid;
  jan_id uuid;
BEGIN
  SELECT id INTO dec_id FROM "MonthlyPlan" WHERE month = '2026-12-01' AND status = 'DRAFT';
  SELECT id INTO jan_id FROM "MonthlyPlan" WHERE month = '2027-01-01';
  IF dec_id IS NULL OR jan_id IS NULL THEN
    RETURN;
  END IF;

  DELETE FROM "PlanLine"
    WHERE "planId" = dec_id AND source = 'SALARY' AND kind IN ('FUND_TRANSFER', 'LOAN_PAYMENT');

  INSERT INTO "PlanLine" (id, "planId", source, kind, label, "amountCents", "fundId", "categoryId", "sortOrder")
  SELECT gen_random_uuid(), dec_id, source, kind, label, "amountCents", "fundId", "categoryId", "sortOrder"
  FROM "PlanLine"
  WHERE "planId" = jan_id AND source = 'SALARY' AND kind IN ('FUND_TRANSFER', 'LOAN_PAYMENT');
END $$;
