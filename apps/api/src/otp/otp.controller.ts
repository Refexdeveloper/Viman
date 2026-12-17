import { Body, Controller, Get, HttpCode, Post, Req } from '@nestjs/common';
import { Request } from 'express';
import { Public } from '../common/decorators';
import { clientIp } from '../common/request';
import { SendOtpDto, VerifyOtpDto } from './dto/otp.dto';
import { OtpService } from './otp.service';

@Controller('public/otp')
export class OtpController {
  constructor(private readonly otp: OtpService) {}

  /** Tells the registration forms whether to ask for mobile verification. */
  @Public()
  @Get()
  async status() {
    return { required: await this.otp.isRequired(), mail: await this.otp.mailReady() };
  }

  @Public()
  @Post('send')
  @HttpCode(200)
  send(@Body() dto: SendOtpDto, @Req() req: Request) {
    return this.otp.send(dto.mobile, dto.email, clientIp(req));
  }

  @Public()
  @Post('verify')
  @HttpCode(200)
  verify(@Body() dto: VerifyOtpDto, @Req() req: Request) {
    return this.otp.verify(dto.mobile, dto.otp, clientIp(req));
  }
}
