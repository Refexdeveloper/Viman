import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Req } from '@nestjs/common';
import { Request } from 'express';
import { AuthUser } from '../common/auth-user';
import { Permissions } from '../common/decorators';
import { CurrentUser, clientIp } from '../common/request';
import { CreatePurposeDto, UpdatePurposeDto } from './dto/purpose.dto';
import { PurposesService } from './purposes.service';

const purposeId = new ParseUUIDPipe({
  exceptionFactory: () => new BadRequestException('Purpose was not found.'),
});

@Controller('purposes')
export class PurposesController {
  constructor(private readonly purposes: PurposesService) {}

  @Get()
  @Permissions('purposes.view')
  list() {
    return this.purposes.list();
  }

  @Get('active')
  @Permissions('visitors.create')
  active() {
    return this.purposes.active();
  }

  @Post()
  @Permissions('purposes.create')
  create(@Body() dto: CreatePurposeDto, @CurrentUser() actor: AuthUser, @Req() req: Request) {
    return this.purposes.create(dto, actor, clientIp(req));
  }

  @Patch(':id')
  @Permissions('purposes.update')
  update(
    @Param('id', purposeId) id: string,
    @Body() dto: UpdatePurposeDto,
    @CurrentUser() actor: AuthUser,
    @Req() req: Request,
  ) {
    return this.purposes.update(id, dto, actor, clientIp(req));
  }
}
