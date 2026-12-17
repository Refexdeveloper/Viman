import { IsArray, IsString, IsUUID, MaxLength } from 'class-validator';

export class CreateRoleDto {
  @IsString({ message: 'Enter a role name.' })
  @MaxLength(60, { message: 'That role name is too long.' })
  name: string;

  @IsArray({ message: 'Choose permissions.' })
  @IsUUID('4', { each: true, message: 'One of the permissions is not valid.' })
  permissionIds: string[];
}
