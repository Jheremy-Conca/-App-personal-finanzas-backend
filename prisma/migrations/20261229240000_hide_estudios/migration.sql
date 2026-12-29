-- Se oculta la meta y el fondo "Estudios" (ya no recibe dinero). Cambio de datos de una sola vez:
--  1. Si quedara algún aporte a "Estudios" en meses sin cobrar (DRAFT), pasa a "Meta grande".
--  2. Solo si el fondo está en S/ 0: se quita su meta y se oculta el fondo (su historial se conserva).
-- Si tiene saldo, no se oculta (para no esconder dinero). Si ya está oculto o faltan los fondos, no hace nada.
DO $$
DECLARE
  est uuid;
  mg uuid;
  l record;
  balance bigint;
BEGIN
  SELECT id INTO est FROM "Fund" WHERE name = 'Estudios' AND NOT archived;
  SELECT id INTO mg FROM "Fund" WHERE name = 'Meta grande' AND NOT archived;
  IF est IS NULL OR mg IS NULL THEN
    RETURN;
  END IF;

  SELECT COALESCE(SUM(CASE WHEN "toFundId" = est THEN "amountCents" ELSE 0 END), 0)
       - COALESCE(SUM(CASE WHEN "fromFundId" = est THEN "amountCents" ELSE 0 END), 0)
    INTO balance
    FROM "Movement";
  IF balance <> 0 THEN
    RETURN;
  END IF;

  FOR l IN
    SELECT pl.id, pl."planId", pl.source, pl."amountCents", pl."sortOrder"
    FROM "PlanLine" pl JOIN "MonthlyPlan" mp ON mp.id = pl."planId"
    WHERE mp.status = 'DRAFT' AND pl.kind = 'FUND_TRANSFER' AND pl."fundId" = est
  LOOP
    UPDATE "PlanLine" SET "amountCents" = "amountCents" + l."amountCents"
      WHERE id = (
        SELECT id FROM "PlanLine"
        WHERE "planId" = l."planId" AND "fundId" = mg AND kind = 'FUND_TRANSFER' AND source = l.source
        ORDER BY "sortOrder" LIMIT 1
      );
    IF NOT FOUND THEN
      INSERT INTO "PlanLine" (id, "planId", source, kind, label, "amountCents", "fundId", "sortOrder")
      VALUES (gen_random_uuid(), l."planId", l.source, 'FUND_TRANSFER',
        CASE WHEN l.source = 'GRATIFICATION' THEN 'Gratificación → Meta grande' ELSE 'Meta grande' END,
        l."amountCents", mg, l."sortOrder");
    END IF;
    DELETE FROM "PlanLine" WHERE id = l.id;
  END LOOP;

  DELETE FROM "Goal" WHERE "fundId" = est;
  UPDATE "Fund" SET archived = true WHERE id = est;
END $$;
