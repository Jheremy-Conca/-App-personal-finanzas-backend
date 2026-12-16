-- Reglas de integridad que Prisma no sabe expresar. Se aplican en la base misma.

ALTER TABLE "Movement" ADD CONSTRAINT "movement_amount_positive" CHECK ("amountCents" > 0);

-- Cada tipo de movimiento exige una forma concreta de fondos de origen/destino.
ALTER TABLE "Movement" ADD CONSTRAINT "movement_shape" CHECK (
  CASE "type"
    WHEN 'OPENING'      THEN "toFundId" IS NOT NULL AND "fromFundId" IS NULL
    WHEN 'INCOME'       THEN "toFundId" IS NOT NULL AND "fromFundId" IS NULL
    WHEN 'EXPENSE'      THEN "fromFundId" IS NOT NULL AND "toFundId" IS NULL
    WHEN 'TRANSFER'     THEN "fromFundId" IS NOT NULL AND "toFundId" IS NOT NULL AND "fromFundId" <> "toFundId"
    WHEN 'LOAN_PAYMENT' THEN "fromFundId" IS NOT NULL AND "toFundId" IS NULL AND "loanId" IS NOT NULL
    WHEN 'ADJUSTMENT'   THEN ("fromFundId" IS NULL) <> ("toFundId" IS NULL)
  END
);

-- Solo los gastos llevan categoría; solo los pagos de préstamo llevan préstamo.
ALTER TABLE "Movement" ADD CONSTRAINT "movement_category_only_expense" CHECK ("categoryId" IS NULL OR "type" = 'EXPENSE');
ALTER TABLE "Movement" ADD CONSTRAINT "movement_loan_only_payment" CHECK ("loanId" IS NULL OR "type" = 'LOAN_PAYMENT');

ALTER TABLE "Goal"        ADD CONSTRAINT "goal_target_positive"      CHECK ("targetCents" > 0);
ALTER TABLE "Loan"        ADD CONSTRAINT "loan_principal_positive"   CHECK ("principalCents" > 0);
ALTER TABLE "Loan"        ADD CONSTRAINT "loan_interest_nonnegative" CHECK ("monthlyInterestBps" >= 0);
ALTER TABLE "MonthlyPlan" ADD CONSTRAINT "plan_amounts_nonnegative"  CHECK ("salaryCents" >= 0 AND "gratificationCents" >= 0);
ALTER TABLE "PlanLine"    ADD CONSTRAINT "planline_amount_positive"  CHECK ("amountCents" > 0);
