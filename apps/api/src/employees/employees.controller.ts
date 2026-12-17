import { Controller, Get, HttpCode, Post, Query, Req } from '@nestjs/common';
import { Request } from 'express';
import { AuthUser } from '../common/auth-user';
import { Permissions } from '../common/decorators';
import { CurrentUser, clientIp } from '../common/request';
import { LocationsService } from '../locations/locations.service';
import { EmployeeSyncService } from './employee-sync.service';
import { EmployeesService } from './employees.service';
import { ListEmployeesDto } from './dto/list-employees.dto';

@Controller('employees')
export class EmployeesController {
  constructor(
    private readonly employees: EmployeesService,
    private readonly syncService: EmployeeSyncService,
    private readonly locations: LocationsService,
  ) {}

  @Get()
  @Permissions('employees.view')
  async list(@Query() query: ListEmployeesDto, @CurrentUser() actor: AuthUser) {
    const locationId = await this.locations.scope(actor, query.locationId);
    return this.employees.list(query.q ?? '', query.page ?? 1, locationId);
  }

  @Post('sync')
  @HttpCode(200)
  @Permissions('employees.sync')
  sync(@CurrentUser() actor: AuthUser, @Req() req: Request) {
    return this.syncService.sync(actor, clientIp(req));
  }
}
