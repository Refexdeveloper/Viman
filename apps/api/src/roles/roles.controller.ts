import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Put, Req } from '@nestjs/common';
import { Request } from 'express';
import { AuthUser } from '../common/auth-user';
import { Permissions } from '../common/decorators';
import { CurrentUser, clientIp } from '../common/request';
import { UpdatePermissionsDto } from './dto/update-permissions.dto';
import { RolesService } from './roles.service';

const roleIdPipe = new ParseUUIDPipe({
  exceptionFactory: () => new BadRequestException('Role was not found.'),
});

@Controller('roles')
export class RolesController {
  constructor(private readonly roles: RolesService) {}

  @Get()
  @Permissions('roles.view')
  list() {
    return this.roles.list();
  }

  @Put(':id/permissions')
  @Permissions('roles.update')
  update(
    @Param('id', roleIdPipe) id: string,
    @Body() dto: UpdatePermissionsDto,
    @CurrentUser() actor: AuthUser,
    @Req() req: Request,
  ) {
    return this.roles.update(id, dto.permissionIds, actor, clientIp(req));
  }
}
