import { BadRequestException, Body, Controller, ForbiddenException, Get, Param, ParseUUIDPipe, Post, Query, Req, StreamableFile } from '@nestjs/common';
import { Request } from 'express';
import { AuthUser } from '../common/auth-user';
import { Permissions } from '../common/decorators';
import { CurrentUser, clientIp } from '../common/request';
import { CheckVisitDto, HostSearchDto, ListRegistrationsDto, PhoneInviteDto, SaveRegistrationDto, SearchVisitsDto } from './dto/registration.dto';
import { VisitorsService } from './visitors.service';

const registrationId = new ParseUUIDPipe({
  exceptionFactory: () => new BadRequestException('Registration was not found.'),
});

@Controller('visitor-registrations')
export class VisitorsController {
  constructor(private readonly visitors: VisitorsService) {}

  @Get('hosts')
  @Permissions('visitors.create')
  hosts(@Query() query: HostSearchDto) {
    return this.visitors.hosts(query.q ?? '');
  }

  @Get('phone-invite')
  @Permissions('visitors.create')
  phoneInvite(@Query() query: PhoneInviteDto) {
    return this.visitors.phoneInvite(query.origin ?? '');
  }

  @Get('search')
  @Permissions('visitors.checkin')
  search(@Query() query: SearchVisitsDto) {
    return this.visitors.search(query.q ?? '');
  }

  @Get('on-site')
  @Permissions('visitors.checkin')
  onSite() {
    return this.visitors.onSite();
  }

  @Get()
  @Permissions('visitors.view')
  list(@Query() query: ListRegistrationsDto) {
    return this.visitors.list(query.page ?? 1);
  }

  @Post()
  @Permissions('visitors.create')
  save(@Body() dto: SaveRegistrationDto, @CurrentUser() actor: AuthUser, @Req() req: Request) {
    return this.visitors.save(dto, actor, clientIp(req));
  }

  @Post('lookup')
  @Permissions('visitors.checkin')
  lookup(@Body() dto: CheckVisitDto) {
    return this.visitors.lookup(dto);
  }

  @Post('check-in')
  @Permissions('visitors.checkin')
  checkIn(@Body() dto: CheckVisitDto, @CurrentUser() actor: AuthUser, @Req() req: Request) {
    return this.visitors.checkIn(dto, actor, clientIp(req));
  }

  @Post('check-out')
  @Permissions('visitors.checkin')
  checkOut(@Body() dto: CheckVisitDto, @CurrentUser() actor: AuthUser, @Req() req: Request) {
    return this.visitors.checkOut(dto, actor, clientIp(req));
  }

  @Post(':id/pass')
  @Permissions('visitors.create')
  pass(@Param('id', registrationId) id: string, @CurrentUser() actor: AuthUser, @Req() req: Request) {
    return this.visitors.issuePass(id, actor, clientIp(req));
  }

  @Get(':id/photo')
  async photo(@Param('id', registrationId) id: string, @CurrentUser() actor: AuthUser) {
    const allowed = ['visitors.view', 'visitors.create', 'visitors.checkin'];
    if (!allowed.some((key) => actor.permissions.has(key))) {
      throw new ForbiddenException('You do not have access.');
    }
    const file = await this.visitors.photo(id);
    return new StreamableFile(file.stream, { type: file.type, disposition: 'inline' });
  }
}
