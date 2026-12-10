import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { Request } from 'express';
import { AuthUser } from '../common/auth-user';
import { Permissions } from '../common/decorators';
import { CurrentUser, clientIp } from '../common/request';
import { CreateUserDto } from './dto/create-user.dto';
import { UsersService } from './users.service';
import { BadRequestException } from '@nestjs/common';

const userIdPipe = new ParseUUIDPipe({
  exceptionFactory: () => new BadRequestException('User was not found.'),
});

@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @Permissions('users.view')
  list() {
    return this.users.list();
  }

  @Post()
  @Permissions('users.create')
  create(@Body() dto: CreateUserDto, @CurrentUser() actor: AuthUser, @Req() req: Request) {
    return this.users.create(dto, actor, clientIp(req));
  }

  @Post(':id/deactivate')
  @HttpCode(200)
  @Permissions('users.deactivate')
  deactivate(
    @Param('id', userIdPipe) id: string,
    @CurrentUser() actor: AuthUser,
    @Req() req: Request,
  ) {
    return this.users.deactivate(id, actor, clientIp(req));
  }
}
