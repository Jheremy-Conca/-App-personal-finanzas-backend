import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module.js';
import { CategoriesController } from './categories/categories.controller.js';
import { FundsController } from './funds/funds.controller.js';
import { FundsService } from './funds/funds.service.js';
import { HealthController } from './health/health.controller.js';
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
    SummaryController,
    PlansController,
    SummaryController,
  ],
  providers: [
    FundsService,
    MovementsService,
    LoansService,
    PlansService,
    SummaryService,
  ],
})
export class AppModule {}
