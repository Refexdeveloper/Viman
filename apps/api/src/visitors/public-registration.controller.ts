import { Body, Controller, Get, Post, Query, Req } from '@nestjs/common';
import { Request } from 'express';
import { Public } from '../common/decorators';
import { clientIp } from '../common/request';
import { HostSearchDto, SaveRegistrationDto, VisitorMatchDto } from './dto/registration.dto';
import { VisitorsService } from './visitors.service';

@Controller('public')
export class PublicRegistrationController {
  constructor(private readonly visitors: VisitorsService) {}

  @Public()
  @Get('purposes')
  purposes() {
    return this.visitors.publicPurposes();
  }

  @Public()
  @Get('hosts')
  hosts(@Query() query: HostSearchDto, @Req() req: Request) {
    return this.visitors.publicHosts(query.q ?? '', clientIp(req));
  }

  @Public()
  @Get('visitors')
  visitorSearch(@Query() query: HostSearchDto, @Req() req: Request) {
    return this.visitors.publicVisitorSearch(query.q ?? '', clientIp(req));
  }

  @Public()
  @Post('visitors/match')
  visitorMatch(@Body() dto: VisitorMatchDto, @Req() req: Request) {
    return this.visitors.publicVisitorMatch(dto.visitorId, dto.mobile, clientIp(req));
  }

  @Public()
  @Post('registrations')
  save(@Body() dto: SaveRegistrationDto, @Req() req: Request) {
    return this.visitors.publicSave(dto, clientIp(req));
  }
}
