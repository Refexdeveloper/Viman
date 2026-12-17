import { IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';

export class DashboardQueryDto {
  @IsOptional()
  @IsUUID('4', { message: 'Choose a location.' })
  locationId?: string;

  /** Inclusive visit-date start (YYYY-MM-DD). Omit with to for all time. */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Enter a valid from date.' })
  from?: string;

  /** Inclusive visit-date end (YYYY-MM-DD). */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Enter a valid to date.' })
  to?: string;

  @IsOptional()
  @IsUUID('4', { message: 'Choose a purpose.' })
  purposeId?: string;

  @IsOptional()
  @IsUUID('4', { message: 'Choose a host.' })
  hostId?: string;
}

export class DashboardHostDto {
  @IsOptional()
  @IsString()
  @MaxLength(80, { message: 'Search is too long.' })
  q?: string;

  @IsOptional()
  @IsUUID('4', { message: 'Choose a location.' })
  locationId?: string;
}
