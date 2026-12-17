import { IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateIntegrationsDto {
  @IsOptional()
  @IsString()
  @MaxLength(300, { message: 'Enter a valid employee API base URL.' })
  adrenalinBaseUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80, { message: 'Enter a company ID.' })
  adrenalinCompanyId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200, { message: 'Enter an employee API username.' })
  adrenalinUsername?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200, { message: 'Enter an employee API password.' })
  adrenalinPassword?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300, { message: 'Enter a valid SMS base URL.' })
  smsBaseUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20, { message: 'Enter a sender ID.' })
  smsSenderId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40, { message: 'Enter a template ID.' })
  smsTemplateId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200, { message: 'Enter an SMS username.' })
  smsUsername?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200, { message: 'Enter an SMS password.' })
  smsPassword?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500, { message: 'Enter an SMS API key.' })
  smsApiKey?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80, { message: 'Enter an SMS client ID.' })
  smsClientId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200, { message: 'Enter an email host.' })
  smtpHost?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5, { message: 'Enter a valid email port.' })
  smtpPort?: string;

  @IsOptional()
  @IsString()
  @MaxLength(254, { message: 'Enter a valid from address.' })
  smtpFrom?: string;

  @IsOptional()
  @IsString()
  @MaxLength(254, { message: 'Enter a valid Front Desk address.' })
  smtpFrontDesk?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200, { message: 'Enter an email username.' })
  smtpUser?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200, { message: 'Enter an email password.' })
  smtpPassword?: string;
}
