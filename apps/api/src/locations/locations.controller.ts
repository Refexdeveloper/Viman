import { Controller, Get } from '@nestjs/common';
import { AuthUser } from '../common/auth-user';
import { CurrentUser } from '../common/request';
import { LocationsService } from './locations.service';

@Controller('locations')
export class LocationsController {
  constructor(private readonly locations: LocationsService) {}

  /** The sites the signed-in person may work with. */
  @Get()
  async list(@CurrentUser() actor: AuthUser) {
    return { locations: await this.locations.visibleTo(actor) };
  }
}
