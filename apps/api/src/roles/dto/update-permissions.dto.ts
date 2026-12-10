import { IsArray, IsUUID } from 'class-validator';

export class UpdatePermissionsDto {
  @IsArray({ message: 'Choose permissions.' })
  @IsUUID('4', { each: true, message: 'One of the permissions is not valid.' })
  permissionIds: string[];
}
