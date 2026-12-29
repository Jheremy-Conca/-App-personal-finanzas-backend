-- Plan sin dinero sobrante para la Tarjeta de video después de comprarla, sin Estudios,
-- y con el Monitor completo en agosto de 2027. Cambio de datos de una sola vez, solo en
-- meses que todavía no se cobraron (DRAFT) y solo si conservan los montos originales:
--   jul 2027: de la gratificación a la tarjeta (817) quedan 345; los 472 pasan al Monitor
--   ago 2027: sin dinero para la tarjeta (225); Monitor 500 → 528; Meta grande +197
--   sep 2027: sin tarjeta (150) ni Monitor (500); todo a Meta grande (117 → 767)
--   oct a dic 2027: sin tarjeta (50) ni Estudios (217); todo a Meta grande (600 → 867)
-- Cada mes sigue repartiendo lo mismo en total. Si se repite, no hace nada.

CREATE OR REPLACE FUNCTION pg_temp.amount_of(plan uuid, fund uuid, src "PlanSource") RETURNS integer AS $f$
  SELECT "amountCents" FROM "PlanLine"
  WHERE "planId" = plan AND "fundId" = fund AND kind = 'FUND_TRANSFER' AND source = src
  ORDER BY "sortOrder" LIMIT 1
$f$ LANGUAGE sql;

CREATE OR REPLACE FUNCTION pg_temp.drop_line(plan uuid, fund uuid, src "PlanSource") RETURNS void AS $f$
  DELETE FROM "PlanLine"
  WHERE "planId" = plan AND "fundId" = fund AND kind = 'FUND_TRANSFER' AND source = src
$f$ LANGUAGE sql;

CREATE OR REPLACE FUNCTION pg_temp.add_to(plan uuid, fund uuid, src "PlanSource", amt integer) RETURNS void AS $f$
BEGIN
  UPDATE "PlanLine" SET "amountCents" = "amountCents" + amt
  WHERE id = (
    SELECT id FROM "PlanLine"
    WHERE "planId" = plan AND "fundId" = fund AND kind = 'FUND_TRANSFER' AND source = src
    ORDER BY "sortOrder" LIMIT 1
  );
  IF NOT FOUND THEN
    INSERT INTO "PlanLine" (id, "planId", source, kind, label, "amountCents", "fundId", "sortOrder")
    VALUES (
      gen_random_uuid(), plan, src, 'FUND_TRANSFER',
      CASE WHEN src = 'GRATIFICATION' THEN 'Gratificación → ' ELSE '' END
        || (SELECT name FROM "Fund" WHERE id = fund),
      amt, fund,
      COALESCE((SELECT MAX("sortOrder") FROM "PlanLine" WHERE "planId" = plan), 0) + 1
    );
  END IF;
END
$f$ LANGUAGE plpgsql;

DO $$
DECLARE
  tarj uuid;
  mon uuid;
  mg uuid;
  estu uuid;
  p record;
BEGIN
  SELECT id INTO tarj FROM "Fund" WHERE name = 'Tarjeta de video' AND NOT archived;
  SELECT id INTO mon FROM "Fund" WHERE name = 'Monitor' AND NOT archived;
  SELECT id INTO mg FROM "Fund" WHERE name = 'Meta grande' AND NOT archived;
  SELECT id INTO estu FROM "Fund" WHERE name = 'Estudios' AND NOT archived;
  IF tarj IS NULL OR mon IS NULL OR mg IS NULL OR estu IS NULL THEN
    RETURN;
  END IF;

  FOR p IN
    SELECT id, to_char(month, 'YYYY-MM') AS ym
    FROM "MonthlyPlan"
    WHERE status = 'DRAFT' AND month BETWEEN '2027-07-01' AND '2027-12-01'
    ORDER BY month
  LOOP
    IF p.ym = '2027-07' THEN
      IF pg_temp.amount_of(p.id, tarj, 'GRATIFICATION') = 81700 THEN
        UPDATE "PlanLine" SET "amountCents" = 34500
          WHERE "planId" = p.id AND "fundId" = tarj AND source = 'GRATIFICATION' AND kind = 'FUND_TRANSFER';
        PERFORM pg_temp.add_to(p.id, mon, 'GRATIFICATION', 47200);
      END IF;
    ELSIF p.ym = '2027-08' THEN
      IF pg_temp.amount_of(p.id, tarj, 'SALARY') = 22500 AND pg_temp.amount_of(p.id, mon, 'SALARY') = 50000 THEN
        PERFORM pg_temp.drop_line(p.id, tarj, 'SALARY');
        PERFORM pg_temp.add_to(p.id, mon, 'SALARY', 2800);
        PERFORM pg_temp.add_to(p.id, mg, 'SALARY', 19700);
      END IF;
    ELSIF p.ym = '2027-09' THEN
      IF pg_temp.amount_of(p.id, tarj, 'SALARY') = 15000 AND pg_temp.amount_of(p.id, mon, 'SALARY') = 50000 THEN
        PERFORM pg_temp.drop_line(p.id, tarj, 'SALARY');
        PERFORM pg_temp.drop_line(p.id, mon, 'SALARY');
        PERFORM pg_temp.add_to(p.id, mg, 'SALARY', 65000);
      END IF;
    ELSE
      IF pg_temp.amount_of(p.id, tarj, 'SALARY') = 5000 AND pg_temp.amount_of(p.id, estu, 'SALARY') = 21700 THEN
        PERFORM pg_temp.drop_line(p.id, tarj, 'SALARY');
        PERFORM pg_temp.drop_line(p.id, estu, 'SALARY');
        PERFORM pg_temp.add_to(p.id, mg, 'SALARY', 26700);
      END IF;
    END IF;
  END LOOP;
END $$;
