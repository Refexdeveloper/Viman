import { Controller, Get } from '@nestjs/common';
import { Permissions } from '../common/decorators';
import { DashboardService } from './dashboard.service';

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get()
  @Permissions('dashboard.view')
  get() {
    return this.dashboard.get();
  }
}
