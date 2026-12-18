import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  Equals,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

/** A phone GPS reading has more than 8 decimal places. Keep six and drop a missing reading. */
function roundGeo(value: unknown): number | undefined {
  if (value == null || value === '') return undefined;
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(number)) return undefined;
  return Math.round(number * 1e6) / 1e6;
}

export const ID_PROOF_TYPES = ['PAN_CARD', 'DRIVING_LICENCE', 'AADHAAR_CARD', 'PASSPORT', 'VOTER_ID', 'OTHER'] as const;

/** Unfyd Document Configuration names. Older labels are accepted and mapped before the extract call. */
export const OCR_DOC_TYPES = ['DRIVING LICENCE', 'PAN', 'VOTER ID', 'PAN Card', 'Voter ID'] as const;

/** Most people in one group, including the person who registers. */
export const MAX_GROUP_SIZE = 20;

/** One more person arriving with the visitor who registers. Each gets their own registration and pass. */
export class GroupMemberDto {
  @IsString()
  @MinLength(1, { message: 'Enter the name of every visitor in the group.' })
  @MaxLength(80, { message: 'Enter the name of every visitor in the group.' })
  name: string;

  @IsString()
  @MaxLength(24, { message: 'Enter a valid mobile number for every visitor in the group.' })
  mobile: string;

  @IsString()
  @MinLength(1, { message: 'Enter a valid email.' })
  @MaxLength(254, { message: 'Enter a valid email.' })
  email: string;

  @IsOptional()
  @IsString()
  @MaxLength(120, { message: 'Enter the company.' })
  company?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2_200_000, { message: 'The photograph is too large.' })
  photo?: string;

  /** WGS84 latitude captured with this member's photograph. */
  @IsOptional()
  @Transform(({ value }) => roundGeo(value))
  @IsNumber({}, { message: 'Photograph location is invalid.' })
  @Min(-90, { message: 'Photograph location is invalid.' })
  @Max(90, { message: 'Photograph location is invalid.' })
  photoLatitude?: number;

  /** WGS84 longitude captured with this member's photograph. */
  @IsOptional()
  @Transform(({ value }) => roundGeo(value))
  @IsNumber({}, { message: 'Photograph location is invalid.' })
  @Min(-180, { message: 'Photograph location is invalid.' })
  @Max(180, { message: 'Photograph location is invalid.' })
  photoLongitude?: number;

  /** Separate from the privacy notice. Required before this person's photograph is turned into a face embedding. */
  @IsOptional()
  @IsBoolean({ message: 'Face matching consent is invalid.' })
  faceMatchConsent?: boolean;

  /** PNG data URL drawn in the signature box. */
  @IsOptional()
  @IsString()
  @MaxLength(600_000, { message: 'The signature is too large.' })
  signature?: string;
}

export class SaveRegistrationDto {
  @IsString()
  @MinLength(1, { message: 'Enter the visitor name.' })
  @MaxLength(80, { message: 'Enter the visitor name.' })
  name: string;

  @IsString()
  @MaxLength(24, { message: 'Enter a valid mobile number.' })
  mobile: string;

  /** The visitor's mail id. Optional. */
  @IsString()
  @MaxLength(254, { message: 'Enter a valid mail id.' })
  email: string;

  /** Personal email. Optional. A value, when present, must be an email address. */
  @IsString()
  @MaxLength(254, { message: 'Enter a valid personal email.' })
  personalEmail: string;

  @IsString()
  @MinLength(1, { message: 'Enter the company.' })
  @MaxLength(120, { message: 'Enter the company.' })
  company: string;

  @IsOptional()
  @IsUUID('4', { message: 'Choose a location.' })
  locationId?: string;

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
  @Max(MAX_GROUP_SIZE, { message: 'Enter the number of visitors.' })
  visitorCount: number;

  /** The other people in the group. Their count must be visitorCount minus one. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_GROUP_SIZE - 1, { message: 'A group can have at most 20 visitors.' })
  @ValidateNested({ each: true })
  @Type(() => GroupMemberDto)
  members?: GroupMemberDto[];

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

  /** Optional on the phone form. When any of these is sent, all three are checked. */
  @IsOptional()
  @IsIn(['PAN_CARD', 'DRIVING_LICENCE', 'VOTER_ID'], { message: 'Choose a Driving Licence, PAN Card, or Election Voter ID.' })
  idProofType?: (typeof ID_PROOF_TYPES)[number];

  @IsOptional()
  @IsString()
  @MaxLength(30, { message: 'Enter the ID proof number.' })
  idProofNumber?: string;

  /** Name as printed on the ID (stored encrypted separately from visitor.name). */
  @IsOptional()
  @IsString()
  @MaxLength(120, { message: 'Enter the name on the ID proof.' })
  idProofName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2_200_000, { message: 'The photograph is too large.' })
  photo?: string;

  /** WGS84 latitude captured with the visitor photograph. Omitted when the phone cannot read location. */
  @IsOptional()
  @Transform(({ value }) => roundGeo(value))
  @IsNumber({}, { message: 'Photograph location is invalid.' })
  @Min(-90, { message: 'Photograph location is invalid.' })
  @Max(90, { message: 'Photograph location is invalid.' })
  photoLatitude?: number;

  /** WGS84 longitude captured with the visitor photograph. Omitted when the phone cannot read location. */
  @IsOptional()
  @Transform(({ value }) => roundGeo(value))
  @IsNumber({}, { message: 'Photograph location is invalid.' })
  @Min(-180, { message: 'Photograph location is invalid.' })
  @Max(180, { message: 'Photograph location is invalid.' })
  photoLongitude?: number;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  proof?: string;

  /** Returned by POST /public/otp/verify. Required on public registrations when SMS is set up. */
  @IsOptional()
  @IsString()
  @MaxLength(80)
  mobileProof?: string;

  /** The 6 digit code from the SMS or email. Checked again when the registration is saved. */
  @IsOptional()
  @IsString()
  @Matches(/^\d{6}$/, { message: 'Enter the 6 digit code.' })
  otp?: string;

  /** Must be true. The visitor agrees to the Privacy Notice before the registration is saved. */
  @Equals(true, { message: 'Agree to the Privacy Notice & Terms and Conditions.' })
  privacyConsent: true;

  /**
   * Optional and separate from privacyConsent. When true, a new photograph is embedded for
   * returning-visitor suggestions at this location. When false, any embedding on this registration is removed.
   */
  @IsOptional()
  @IsBoolean({ message: 'Face matching consent is invalid.' })
  faceMatchConsent?: boolean;

  /** PNG data URL drawn in the signature box. */
  @IsOptional()
  @IsString()
  @MaxLength(600_000, { message: 'The signature is too large.' })
  signature?: string;
}

export class FaceSuggestDto {
  @IsString()
  @MaxLength(2_200_000, { message: 'The photograph is too large.' })
  photo: string;

  @IsUUID('4', { message: 'Choose a location.' })
  locationId: string;

  /** Must be true. Suggesting a match processes the photograph as a face embedding. */
  @Equals(true, { message: 'Face matching needs the visitor’s consent.' })
  faceMatchConsent: true;
}

export class HostSearchDto {
  @IsOptional()
  @IsString()
  @MaxLength(80, { message: 'Search is too long.' })
  q?: string;

  @IsOptional()
  @IsUUID('4', { message: 'Choose a location.' })
  locationId?: string;
}

export class VisitorMatchDto {
  @IsUUID('4', { message: 'Enter the mobile number again.' })
  visitorId: string;

  @IsString()
  @MaxLength(24, { message: 'Enter a valid mobile number.' })
  mobile: string;
}

export class SearchVisitsDto {
  @IsOptional()
  @IsString()
  @MaxLength(80, { message: 'Search is too long.' })
  q?: string;

  @IsOptional()
  @IsUUID('4', { message: 'Choose a location.' })
  locationId?: string;
}

export class LocationQueryDto {
  @IsOptional()
  @IsUUID('4', { message: 'Choose a location.' })
  locationId?: string;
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

  @IsOptional()
  @IsUUID('4', { message: 'Choose a location.' })
  locationId?: string;
}

export class ListRegistrationsDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Enter a page number.' })
  @Min(1, { message: 'Enter a page number.' })
  @Max(100000, { message: 'Enter a page number.' })
  page?: number;

  @IsOptional()
  @IsUUID('4', { message: 'Choose a location.' })
  locationId?: string;

  /** Desk board: waiting, on site, and today's checked-out visits. */
  @IsOptional()
  @IsIn(['1'], { message: 'Check the list.' })
  board?: string;
}

/** Page and API addresses used to build a phone registration link for one location. */
export class RegisterLinkDto {
  @IsUUID('4', { message: 'Choose a location.' })
  locationId: string;

  @IsString()
  @MaxLength(300)
  page: string;

  @IsString()
  @MaxLength(300)
  api: string;
}

export class OcrExtractDto {
  @IsString()
  @IsIn(OCR_DOC_TYPES, { message: 'Choose PAN, Voter ID, or Driving Licence.' })
  documentType: (typeof OCR_DOC_TYPES)[number];

  /** data:image/jpeg|png or data:application/pdf;base64,... */
  @IsString()
  @MaxLength(12_000_000, { message: 'The ID file is too large.' })
  image: string;
}
