import { BadRequestException, Body, Controller, ForbiddenException, Get, Param, ParseUUIDPipe, Post, Query, Req, StreamableFile } from '@nestjs/common';
import { Request } from 'express';
import { AuthUser } from '../common/auth-user';
import { Permissions, Public } from '../common/decorators';
import { CurrentUser, clientIp } from '../common/request';
import {
  CheckVisitDto,
  FaceSuggestDto,
  HostSearchDto,
  ListRegistrationsDto,
  LocationQueryDto,
  OcrExtractDto,
  PhoneInviteDto,
  SaveRegistrationDto,
  SearchVisitsDto,
} from './dto/registration.dto';
import { OcrService } from './ocr.service';
import { VisitorsService } from './visitors.service';

const registrationId = new ParseUUIDPipe({
  exceptionFactory: () => new BadRequestException('Registration was not found.'),
});

@Controller('visitor-registrations')
export class VisitorsController {
  constructor(
    private readonly visitors: VisitorsService,
    private readonly ocr: OcrService,
  ) {}

  @Get('hosts')
  @Permissions('visitors.create')
  hosts(@Query() query: HostSearchDto, @CurrentUser() actor: AuthUser) {
    return this.visitors.hostsFor(query.q ?? '', actor, query.locationId);
  }

  /** Returning visitors for the desk form: search by name or mobile. */
  @Get('visitors')
  @Permissions('visitors.create')
  findVisitors(@Query() query: HostSearchDto, @CurrentUser() actor: AuthUser) {
    return this.visitors.findVisitors(query.q ?? '', actor);
  }

  @Get('phone-invite')
  @Permissions('visitors.create')
  phoneInvite(@Query() query: PhoneInviteDto, @CurrentUser() actor: AuthUser) {
    return this.visitors.phoneInvite(query.origin ?? '', actor, query.locationId);
  }

  @Get('search')
  @Permissions('visitors.checkin')
  search(@Query() query: SearchVisitsDto, @CurrentUser() actor: AuthUser) {
    return this.visitors.search(query.q ?? '', actor, query.locationId);
  }

  @Get('on-site')
  @Permissions('visitors.checkin')
  onSite(@Query() query: LocationQueryDto, @CurrentUser() actor: AuthUser) {
    return this.visitors.onSite(actor, query.locationId);
  }

  @Get()
  @Permissions('visitors.view')
  list(@Query() query: ListRegistrationsDto, @CurrentUser() actor: AuthUser) {
    return this.visitors.list(query.page ?? 1, actor, query.locationId, query.board === '1');
  }

  @Post()
  @Permissions('visitors.create')
  save(@Body() dto: SaveRegistrationDto, @CurrentUser() actor: AuthUser, @Req() req: Request) {
    return this.visitors.save(dto, actor, clientIp(req));
  }

  /**
   * Desk OCR: upload ID image, Unfyd extracts fields. Does not save the registration.
   * Temp file is served at GET ocr-temp/:id — point UNFYD_PUBLIC_BASE_URL at this API, or at the website plus /backend.
   */
  @Post('ocr')
  @Permissions('visitors.create')
  ocrExtract(@Body() dto: OcrExtractDto) {
    return this.ocr.extract(dto.documentType, dto.image);
  }

  /** Public so Unfyd can download the temp ID image. UUID is unguessable; files expire in ~15 minutes. */
  @Public()
  @Get('ocr-temp/:id')
  async ocrTemp(@Param('id') id: string) {
    const file = await this.ocr.tempFile(id);
    return new StreamableFile(file.stream, { type: file.type, disposition: 'inline' });
  }

  /**
   * Suggests a returning visitor from a photograph at this location.
   * Staff confirm a strong match on the form. This does not check anyone in.
   */
  @Post('face-suggest')
  @Permissions('visitors.create')
  faceSuggest(@Body() dto: FaceSuggestDto, @CurrentUser() actor: AuthUser, @Req() req: Request) {
    return this.visitors.suggestFace(dto, actor, clientIp(req));
  }

  @Post('lookup')
  @Permissions('visitors.checkin')
  lookup(@Body() dto: CheckVisitDto, @CurrentUser() actor: AuthUser) {
    return this.visitors.lookup(dto, actor);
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

  @Get(':id/pass')
  passView(@Param('id', registrationId) id: string, @CurrentUser() actor: AuthUser) {
    const allowed = ['visitors.view', 'visitors.create', 'visitors.checkin'];
    if (!allowed.some((key) => actor.permissions.has(key))) {
      throw new ForbiddenException('You do not have access.');
    }
    return this.visitors.viewPass(id, actor);
  }

  @Post(':id/pass')
  @Permissions('visitors.create')
  pass(@Param('id', registrationId) id: string, @CurrentUser() actor: AuthUser, @Req() req: Request) {
    return this.visitors.issuePass(id, actor, clientIp(req));
  }

  @Get(':id/signature')
  async signature(@Param('id', registrationId) id: string, @CurrentUser() actor: AuthUser) {
    const allowed = ['visitors.view', 'visitors.create', 'visitors.checkin'];
    if (!allowed.some((key) => actor.permissions.has(key))) {
      throw new ForbiddenException('You do not have access.');
    }
    const file = await this.visitors.signature(id, actor);
    return new StreamableFile(file.stream, { type: file.type, disposition: 'inline' });
  }

  @Get(':id/photo')
  async photo(@Param('id', registrationId) id: string, @CurrentUser() actor: AuthUser) {
    const allowed = ['visitors.view', 'visitors.create', 'visitors.checkin'];
    if (!allowed.some((key) => actor.permissions.has(key))) {
      throw new ForbiddenException('You do not have access.');
    }
    const file = await this.visitors.photo(id, actor);
    return new StreamableFile(file.stream, { type: file.type, disposition: 'inline' });
  }
}
