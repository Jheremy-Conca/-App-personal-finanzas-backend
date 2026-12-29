import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module.js';
import { BackupController } from './backup/backup.controller.js';
import { BackupService } from './backup/backup.service.js';
import { ReportsController } from './reports/reports.controller.js';
import { ReportsService } from './reports/reports.service.js';
import { CategoriesController } from './categories/categories.controller.js';
import { CategoriesService } from './categories/categories.service.js';
import { FundsController } from './funds/funds.controller.js';
import { FundsService } from './funds/funds.service.js';
import { HealthController } from './health/health.controller.js';
import { ReceivablesController } from './receivables/receivables.controller.js';
import { ReceivablesService } from './receivables/receivables.service.js';
import { LoansController } from './loans/loans.controller.js';
import { LoansService } from './loans/loans.service.js';
import { MovementsController } from './movements/movements.controller.js';
import { MovementsService } from './movements/movements.service.js';
import { SummaryController } from './summary/summary.controller.js';
import { SummaryService } from './summary/summary.service.js';
import { PlansController } from './plans/plans.controller.js';
import { PlansService } from './plans/plans.service.js';
import { PrismaModule } from './prisma/prisma.module.js';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [
    HealthController,
    FundsController,
    CategoriesController,
    MovementsController,
    LoansController,
    ReceivablesController,
    SummaryController,
    PlansController,
    ReportsController,
    BackupController,
  ],
  providers: [
    FundsService,
    CategoriesService,
    MovementsService,
    LoansService,
    ReceivablesService,
    PlansService,
    SummaryService,
    ReportsService,
    BackupService,
  ],
})
export class AppModule {}
