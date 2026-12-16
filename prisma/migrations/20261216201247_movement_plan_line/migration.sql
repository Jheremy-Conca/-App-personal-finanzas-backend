-- AlterTable
ALTER TABLE "Movement" ADD COLUMN     "planLineId" UUID;

-- CreateIndex
CREATE INDEX "Movement_planLineId_idx" ON "Movement"("planLineId");

-- AddForeignKey
ALTER TABLE "Movement" ADD CONSTRAINT "Movement_planLineId_fkey" FOREIGN KEY ("planLineId") REFERENCES "PlanLine"("id") ON DELETE SET NULL ON UPDATE CASCADE;
