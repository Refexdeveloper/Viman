import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export class SendOtpDto {
  @IsString()
  @MaxLength(24, { message: 'Enter a valid mobile number.' })
  mobile: string;

  /** Work email. Required when the mobile number is outside India, because SMS is not sent there. */
  @IsOptional()
  @IsString()
  @MaxLength(254, { message: 'Enter a valid work email.' })
  email?: string;
}

export class VerifyOtpDto {
  @IsString()
  @MaxLength(24, { message: 'Enter a valid mobile number.' })
  mobile: string;

  @IsString()
  @Matches(/^\d{6}$/, { message: 'Enter the 6 digit code.' })
  otp: string;
}
