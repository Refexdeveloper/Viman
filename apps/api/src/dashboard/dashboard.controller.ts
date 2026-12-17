import { Controller, Get, Query } from '@nestjs/common';
import { AuthUser } from '../common/auth-user';
import { Permissions } from '../common/decorators';
import { CurrentUser } from '../common/request';
import { DashboardHostDto, DashboardQueryDto } from './dto/dashboard-query.dto';
import { DashboardService } from './dashboard.service';

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get()
  @Permissions('dashboard.view')
  get(@Query() query: DashboardQueryDto, @CurrentUser() actor: AuthUser) {
    return this.dashboard.get(actor, query);
  }

  @Get('hosts')
  @Permissions('dashboard.view')
  hosts(@Query() query: DashboardHostDto, @CurrentUser() actor: AuthUser) {
    return this.dashboard.hosts(query.q ?? '', actor, query.locationId);
  }
}
