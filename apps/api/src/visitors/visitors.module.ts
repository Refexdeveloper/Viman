import { Module } from '@nestjs/common';
import { OtpModule } from '../otp/otp.module';
import { FaceService } from './face/face.service';
import { OcrService } from './ocr.service';
import { PublicRegistrationController } from './public-registration.controller';
import { VisitorsController } from './visitors.controller';
import { VisitorsService } from './visitors.service';

@Module({
  imports: [OtpModule],
  controllers: [VisitorsController, PublicRegistrationController],
  providers: [VisitorsService, OcrService, FaceService],
})
export class VisitorsModule {}