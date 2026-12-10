import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

export class LoginDto {
  @IsEmail({}, { message: 'Enter a valid email.' })
  @MaxLength(254, { message: 'Enter a valid email.' })
  email: string;

  @IsString()
  @MinLength(1, { message: 'Enter a password.' })
  @MaxLength(200, { message: 'Enter a password.' })
  password: string;
}
