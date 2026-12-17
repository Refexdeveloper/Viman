import { Body, Controller, Get, HttpCode, Post, Put, Req } from '@nestjs/common';
import { Request } from 'express';
import { AuthUser } from '../common/auth-user';
import { Permissions } from '../common/decorators';
import { CurrentUser, clientIp } from '../common/request';
import { IdProofViewDto } from './dto/id-proof-view.dto';
import { TestEmailDto } from './dto/test-email.dto';
import { UpdateIntegrationsDto } from './dto/update-integrations.dto';
import { SettingsService } from './settings.service';

@Controller('settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get('security')
  @Permissions('settings.view')
  security() {
    return this.settings.security();
  }

  @Put('id-proof-view')
  @Permissions('settings.update')
  setIdProofView(@Body() dto: IdProofViewDto, @CurrentUser() actor: AuthUser, @Req() req: Request) {
    return this.settings.setIdProofView(dto.enabled, actor, clientIp(req));
  }

  @Post('migrations/deploy')
  @HttpCode(200)
  @Permissions('settings.update')
  deployMigrations(@CurrentUser() actor: AuthUser, @Req() req: Request) {
    return this.settings.runMigrations(actor, clientIp(req));
  }

  @Get('integrations')
  @Permissions('settings.view')
  integrations() {
    return this.settings.integrations();
  }

  @Put('integrations')
  @Permissions('settings.update')
  update(@Body() dto: UpdateIntegrationsDto, @CurrentUser() actor: AuthUser, @Req() req: Request) {
    return this.settings.update(dto, actor, clientIp(req));
  }

  @Post('integrations/test-email')
  @HttpCode(200)
  @Permissions('settings.update')
  testEmail(@Body() dto: TestEmailDto, @CurrentUser() actor: AuthUser, @Req() req: Request) {
    return this.settings.sendTestEmail(dto.to, actor, clientIp(req));
  }
}
