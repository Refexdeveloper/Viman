import { IsEmail, IsOptional, IsString, IsUUID, MaxLength, MinLength, ValidateIf } from 'class-validator';

export class UpdateUserDto {
  @IsString()
  @MinLength(1, { message: 'Enter a name.' })
  @MaxLength(80, { message: 'Enter a name.' })
  name: string;

  @IsEmail({}, { message: 'Enter a valid email.' })
  @MaxLength(254, { message: 'Enter a valid email.' })
  email: string;

  /** Leave blank to keep the current password. */
  @IsOptional()
  @ValidateIf((row) => typeof row.password === 'string' && row.password.length > 0)
  @IsString()
  @MinLength(8, { message: 'Use at least 8 characters.' })
  @MaxLength(72, { message: 'Use at most 72 characters.' })
  password?: string;

  @IsUUID('4', { message: 'Choose a role.' })
  roleId: string;

  @IsOptional()
  @IsUUID('4', { message: 'Choose a location.' })
  locationId?: string;
}
