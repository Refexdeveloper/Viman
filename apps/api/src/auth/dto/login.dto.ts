import { IsEmail, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class LoginDto {
  @IsEmail({}, { message: 'Enter a valid email.' })
  @MaxLength(254, { message: 'Enter a valid email.' })
  email: string;

  @IsString()
  @MinLength(1, { message: 'Enter a password.' })
  @MaxLength(200, { message: 'Enter a password.' })
  password: string;

  /** The location sign-in page the person used, such as "towers". Left out on /sign-in. */
  @IsOptional()
  @IsString()
  @MaxLength(40, { message: 'Choose a location.' })
  locationCode?: string;
}
