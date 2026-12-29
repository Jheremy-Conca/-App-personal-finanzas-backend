-- Quedaron aportes a "Dota 2" en meses del plan que aún no se cobran (diciembre 2026 y enero 2027
-- copiaron las líneas de un mes ya confirmado). Cambio de datos de una sola vez: en los meses DRAFT,
-- ese aporte pasa mitad a "Emergencia" y mitad a "Tarjeta de video", y la línea de Dota 2 se quita.
-- No toca meses confirmados ni saldos. Si ya no hay líneas de Dota 2, no hace nada.
DO $$
DECLARE
  dota uuid;
  emer uuid;
  tarj uuid;
  l record;
  target uuid;
  part integer;
BEGIN
  SELECT id INTO dota FROM "Fund" WHERE name = 'Dota 2';
  SELECT id INTO emer FROM "Fund" WHERE name = 'Emergencia';
  SELECT id INTO tarj FROM "Fund" WHERE name = 'Tarjeta de video';
  IF dota IS NULL OR emer IS NULL OR tarj IS NULL THEN
    RETURN;
  END IF;

  FOR l IN
    SELECT pl.id, pl."planId", pl."amountCents", pl."sortOrder"
    FROM "PlanLine" pl
    JOIN "MonthlyPlan" mp ON mp.id = pl."planId"
    WHERE mp.status = 'DRAFT'
      AND pl.kind = 'FUND_TRANSFER'
      AND pl.source = 'SALARY'
      AND pl."fundId" = dota
  LOOP
    FOR i IN 1..2 LOOP
      target := CASE WHEN i = 1 THEN emer ELSE tarj END;
      part := CASE WHEN i = 1 THEN l."amountCents" / 2 ELSE l."amountCents" - l."amountCents" / 2 END;
      CONTINUE WHEN part <= 0;
      UPDATE "PlanLine" SET "amountCents" = "amountCents" + part
        WHERE id = (
          SELECT id FROM "PlanLine"
          WHERE "planId" = l."planId" AND "fundId" = target
            AND kind = 'FUND_TRANSFER' AND source = 'SALARY'
          ORDER BY "sortOrder" LIMIT 1
        );
      IF NOT FOUND THEN
        INSERT INTO "PlanLine" (id, "planId", source, kind, label, "amountCents", "fundId", "sortOrder")
        VALUES (
          gen_random_uuid(), l."planId", 'SALARY', 'FUND_TRANSFER',
          (SELECT name FROM "Fund" WHERE id = target), part, target, l."sortOrder"
        );
      END IF;
    END LOOP;
    DELETE FROM "PlanLine" WHERE id = l.id;
  END LOOP;
END $$;
