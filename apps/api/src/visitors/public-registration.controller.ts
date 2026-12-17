import { Body, Controller, Get, Post, Query, Req } from '@nestjs/common';
import { Request } from 'express';
import { Public } from '../common/decorators';
import { clientIp } from '../common/request';
import { LocationsService } from '../locations/locations.service';
import { FaceSuggestDto, HostSearchDto, OcrExtractDto, RegisterLinkDto, SaveRegistrationDto, VisitorMatchDto } from './dto/registration.dto';
import { OcrService } from './ocr.service';
import { VisitorsService } from './visitors.service';

@Controller('public')
export class PublicRegistrationController {
  constructor(
    private readonly visitors: VisitorsService,
    private readonly locationService: LocationsService,
    private readonly ocr: OcrService,
  ) {}

  @Public()
  @Get('purposes')
  purposes() {
    return this.visitors.publicPurposes();
  }

  @Public()
  @Get('locations')
  locations() {
    return this.locationService.publicList();
  }

  /** QR a phone can scan to register at this location. Localhost is rewritten to this PC's network address. */
  @Public()
  @Get('register-link')
  registerLink(@Query() query: RegisterLinkDto, @Req() req: Request) {
    return this.visitors.publicRegisterLink(query.locationId, query.page, query.api, clientIp(req));
  }

  @Public()
  @Get('hosts')
  hosts(@Query() query: HostSearchDto, @Req() req: Request) {
    return this.visitors.publicHosts(query.q ?? '', query.locationId, clientIp(req));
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

  /** A strong face match fills the returning visit. It does not check anyone in. */
  @Public()
  @Post('visitors/face')
  visitorFace(@Body() dto: FaceSuggestDto, @Req() req: Request) {
    return this.visitors.publicFaceMatch(dto.photo, dto.locationId, clientIp(req));
  }

  @Public()
  @Post('registrations')
  save(@Body() dto: SaveRegistrationDto, @Req() req: Request) {
    return this.visitors.publicSave(dto, clientIp(req));
  }

  /** Phone registration: photograph a Driving Licence, PAN Card, or Voter ID and fill the number and name. */
  @Public()
  @Post('ocr')
  ocrExtract(@Body() dto: OcrExtractDto) {
    return this.ocr.extract(dto.documentType, dto.image);
  }
}
