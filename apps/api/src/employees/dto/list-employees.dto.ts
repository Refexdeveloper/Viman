import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

export class ListEmployeesDto {
  @IsOptional()
  @IsString()
  @MaxLength(80, { message: 'Search is too long.' })
  q?: string;

  @IsOptional()
  @IsUUID('4', { message: 'Choose a location.' })
  locationId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Enter a page number.' })
  @Min(1, { message: 'Enter a page number.' })
  @Max(100000, { message: 'Enter a page number.' })
  page?: number;
}
