-- AlterTable
ALTER TABLE "MonthlyPlan" ADD COLUMN     "actualGratificationCents" INTEGER,
ADD COLUMN     "actualSalaryCents" INTEGER;

-- AlterTable
ALTER TABLE "Movement" ADD COLUMN     "planId" UUID;

-- CreateIndex
CREATE INDEX "Movement_planId_idx" ON "Movement"("planId");

-- AddForeignKey
ALTER TABLE "Movement" ADD CONSTRAINT "Movement_planId_fkey" FOREIGN KEY ("planId") REFERENCES "MonthlyPlan"("id") ON DELETE SET NULL ON UPDATE CASCADE;
