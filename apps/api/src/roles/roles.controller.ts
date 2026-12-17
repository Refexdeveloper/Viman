import { BadRequestException, Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put, Req } from '@nestjs/common';
import { Request } from 'express';
import { AuthUser } from '../common/auth-user';
import { Permissions } from '../common/decorators';
import { CurrentUser, clientIp } from '../common/request';
import { CreateRoleDto } from './dto/create-role.dto';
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

  @Post()
  @Permissions('roles.update')
  create(@Body() dto: CreateRoleDto, @CurrentUser() actor: AuthUser, @Req() req: Request) {
    return this.roles.create(dto.name, dto.permissionIds, actor, clientIp(req));
  }

  @Delete(':id')
  @Permissions('roles.update')
  remove(@Param('id', roleIdPipe) id: string, @CurrentUser() actor: AuthUser, @Req() req: Request) {
    return this.roles.remove(id, actor, clientIp(req));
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
