import { Module } from '@nestjs/common';
import { PublicRegistrationController } from './public-registration.controller';
import { VisitorsController } from './visitors.controller';
import { VisitorsService } from './visitors.service';

@Module({
  controllers: [VisitorsController, PublicRegistrationController],
  providers: [VisitorsService],
})
export class VisitorsModule {}