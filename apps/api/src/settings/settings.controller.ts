import { Body, Controller, Get, Put, Req } from '@nestjs/common';
import { Request } from 'express';
import { AuthUser } from '../common/auth-user';
import { Permissions } from '../common/decorators';
import { CurrentUser, clientIp } from '../common/request';
import { UpdateIntegrationsDto } from './dto/update-integrations.dto';
import { SettingsService } from './settings.service';

@Controller('settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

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
}
