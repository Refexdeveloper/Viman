import { IsEmail, IsOptional, MaxLength } from 'class-validator';

export class TestEmailDto {
  /** Where to send the test. Left out, it goes to the Front Desk address. */
  @IsOptional()
  @IsEmail({}, { message: 'Enter a valid email address.' })
  @MaxLength(254, { message: 'Enter a valid email address.' })
  to?: string;
}
