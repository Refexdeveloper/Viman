import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

export const REPORT_STATUSES = ['EXPECTED', 'WAITING', 'REJECTED', 'ON_SITE', 'CHECKED_OUT'] as const;

export class ReportQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(10, { message: 'Enter the date range.' })
  from?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10, { message: 'Enter the date range.' })
  to?: string;

  @IsOptional()
  @IsUUID('4', { message: 'Choose a purpose.' })
  purposeId?: string;

  @IsOptional()
  @IsUUID('4', { message: 'Choose a host.' })
  hostId?: string;

  @IsOptional()
  @IsIn(REPORT_STATUSES, { message: 'Choose a status.' })
  status?: (typeof REPORT_STATUSES)[number];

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

export class ReportHostDto {
  @IsOptional()
  @IsString()
  @MaxLength(80, { message: 'Search is too long.' })
  q?: string;

  @IsOptional()
  @IsUUID('4', { message: 'Choose a location.' })
  locationId?: string;
}

export class UpdateApprovalDto {
  @IsBoolean({ message: 'Choose whether the host must approve.' })
  enabled: boolean;
}
