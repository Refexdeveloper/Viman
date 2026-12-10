import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';

export const ID_PROOF_TYPES = ['PAN_CARD', 'DRIVING_LICENCE', 'AADHAAR_CARD', 'PASSPORT', 'VOTER_ID', 'OTHER'] as const;

export class SaveRegistrationDto {
  @IsString()
  @MinLength(1, { message: 'Enter the visitor name.' })
  @MaxLength(80, { message: 'Enter the visitor name.' })
  name: string;

  @IsString()
  @MaxLength(20, { message: 'Enter a valid mobile number.' })
  mobile: string;

  @IsString()
  @MaxLength(254, { message: 'Enter a valid email.' })
  email: string;

  @IsString()
  @MinLength(1, { message: 'Enter the company.' })
  @MaxLength(120, { message: 'Enter the company.' })
  company: string;

  @IsUUID('4', { message: 'Choose a purpose.' })
  purposeId: string;

  @IsOptional()
  @IsString()
  @MaxLength(80, { message: 'Enter the purpose.' })
  customPurpose?: string;

  @IsUUID('4', { message: 'Choose a host.' })
  hostEmployeeId: string;

  @Type(() => Number)
  @IsInt({ message: 'Enter the number of visitors.' })
  @Min(1, { message: 'Enter the number of visitors.' })
  @Max(20, { message: 'Enter the number of visitors.' })
  visitorCount: number;

  @IsString()
  @MaxLength(10, { message: 'Enter the visit date.' })
  visitDate: string;

  @IsString()
  @MaxLength(5, { message: 'Enter the arrival time.' })
  arrivalTime: string;

  @IsOptional()
  @IsString()
  @MaxLength(500, { message: 'Remarks are too long.' })
  remarks?: string;

  @IsOptional()
  @IsIn(ID_PROOF_TYPES, { message: 'Choose an ID proof.' })
  idProofType?: (typeof ID_PROOF_TYPES)[number];

  @IsOptional()
  @IsString()
  @MaxLength(30, { message: 'Enter the ID proof number.' })
  idProofNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2_200_000, { message: 'The photograph is too large.' })
  photo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  proof?: string;
}

export class HostSearchDto {
  @IsOptional()
  @IsString()
  @MaxLength(80, { message: 'Search is too long.' })
  q?: string;
}

export class VisitorMatchDto {
  @IsUUID('4', { message: 'Search for your name again.' })
  visitorId: string;

  @IsString()
  @MaxLength(20, { message: 'Enter a valid mobile number.' })
  mobile: string;
}

export class SearchVisitsDto {
  @IsOptional()
  @IsString()
  @MaxLength(80, { message: 'Search is too long.' })
  q?: string;
}

export class CheckVisitDto {
  @IsOptional()
  @IsString()
  @MaxLength(80, { message: 'This pass was not found.' })
  token?: string;

  @IsOptional()
  @IsUUID('4', { message: 'Registration was not found.' })
  registrationId?: string;
}

export class PhoneInviteDto {
  @IsOptional()
  @IsString()
  @MaxLength(200, { message: 'The registration link could not be created.' })
  origin?: string;
}

export class ListRegistrationsDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Enter a page number.' })
  @Min(1, { message: 'Enter a page number.' })
  @Max(100000, { message: 'Enter a page number.' })
  page?: number;
}
