import { IsEmail, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

export class CreateUserDto {
  @IsString()
  @MinLength(1, { message: 'Enter a name.' })
  @MaxLength(80, { message: 'Enter a name.' })
  name: string;

  @IsEmail({}, { message: 'Enter a valid email.' })
  @MaxLength(254, { message: 'Enter a valid email.' })
  email: string;

  @IsString()
  @MinLength(8, { message: 'Use at least 8 characters.' })
  @MaxLength(72, { message: 'Use at most 72 characters.' })
  password: string;

  @IsUUID('4', { message: 'Choose a role.' })
  roleId: string;

  /** The site this person works at. Leave out for access to every location. */
  @IsOptional()
  @IsUUID('4', { message: 'Choose a location.' })
  locationId?: string;
}
