import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, Res } from '@nestjs/common';
import { Request, Response } from 'express';
import { AuthUser } from '../common/auth-user';
import { Permissions } from '../common/decorators';
import { CurrentUser, clientIp } from '../common/request';
import { ReportHostDto, ReportQueryDto, UpdateApprovalDto } from './dto/report-query.dto';
import { ReportsService } from './reports.service';

const registrationId = new ParseUUIDPipe({
  exceptionFactory: () => new BadRequestException('Registration was not found.'),
});

@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('hosts')
  @Permissions('reports.view')
  hosts(@Query() query: ReportHostDto, @CurrentUser() actor: AuthUser) {
    return this.reports.hosts(query.q ?? '', actor, query.locationId);
  }

  @Get('export')
  @Permissions('reports.view')
  async exportCsv(@Query() query: ReportQueryDto, @CurrentUser() actor: AuthUser, @Res() res: Response) {
    const file = await this.reports.exportCsv(query, actor);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.send(file.csv);
  }

  @Get()
  @Permissions('reports.view')
  list(@Query() query: ReportQueryDto, @CurrentUser() actor: AuthUser) {
    return this.reports.list(query, actor);
  }

  @Patch('approval')
  @Permissions('settings.update')
  approval(@Body() dto: UpdateApprovalDto, @CurrentUser() actor: AuthUser, @Req() req: Request) {
    return this.reports.setApproval(dto.enabled, actor, clientIp(req));
  }

  @Post(':id/approve')
  @Permissions('reports.view')
  approve(@Param('id', registrationId) id: string, @CurrentUser() actor: AuthUser, @Req() req: Request) {
    return this.reports.decide(id, 'approve', actor, clientIp(req));
  }

  @Post(':id/reject')
  @Permissions('reports.view')
  reject(@Param('id', registrationId) id: string, @CurrentUser() actor: AuthUser, @Req() req: Request) {
    return this.reports.decide(id, 'reject', actor, clientIp(req));
  }
}
