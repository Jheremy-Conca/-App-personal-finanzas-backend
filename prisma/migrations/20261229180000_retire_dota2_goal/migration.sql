-- Se cancela la meta "Arcana" (fondo "Dota 2"). Cambio de datos de una sola vez:
--  1. En los meses del plan que todavía no se cobraron (DRAFT), los aportes a "Dota 2"
--     pasan mitad a "Emergencia" y mitad a "Tarjeta de video".
--  2. El saldo del fondo "Dota 2" se transfiere a "Emergencia" (no es un gasto).
--  3. Se quita la meta y se oculta el fondo (su historial se conserva).
-- Si ya se aplicó, o si faltan esos fondos (base nueva o vacía), no hace nada.
DO $$
DECLARE
  dota uuid;
  emer uuid;
  tarj uuid;
  l record;
  target uuid;
  part integer;
  amount integer;
  balance bigint;
BEGIN
  SELECT id INTO dota FROM "Fund" WHERE name = 'Dota 2' AND NOT archived;
  SELECT id INTO emer FROM "Fund" WHERE name = 'Emergencia';
  SELECT id INTO tarj FROM "Fund" WHERE name = 'Tarjeta de video';
  IF dota IS NULL OR emer IS NULL OR tarj IS NULL THEN
    RETURN;
  END IF;

  -- 1. Plan: mitad a Emergencia, mitad a Tarjeta de video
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

  -- 2. Saldo de Dota 2 → Emergencia
  SELECT COALESCE(SUM(CASE WHEN "toFundId" = dota THEN "amountCents" ELSE 0 END), 0)
       - COALESCE(SUM(CASE WHEN "fromFundId" = dota THEN "amountCents" ELSE 0 END), 0)
    INTO balance
    FROM "Movement";
  IF balance > 0 THEN
    INSERT INTO "Movement" (id, type, "occurredOn", "amountCents", "fromFundId", "toFundId", note, "createdAt", "updatedAt")
    VALUES (
      gen_random_uuid(), 'TRANSFER', (now() AT TIME ZONE 'America/Lima')::date, balance::integer,
      dota, emer, 'Se cancela la meta Arcana: el saldo de Dota 2 pasa a Emergencia', now(), now()
    );
  END IF;

  -- 3. Quitar la meta y ocultar el fondo
  DELETE FROM "Goal" WHERE "fundId" = dota;
  UPDATE "Fund" SET archived = true WHERE id = dota;
END $$;
