import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CreatePurposeDto {
  @IsString()
  @MinLength(2, { message: 'Enter a purpose.' })
  @MaxLength(60, { message: 'Enter a purpose.' })
  name: string;
}

export class UpdatePurposeDto {
  @IsOptional()
  @IsString()
  @MinLength(2, { message: 'Enter a purpose.' })
  @MaxLength(60, { message: 'Enter a purpose.' })
  name?: string;

  @IsOptional()
  @IsBoolean({ message: 'Choose active or inactive.' })
  active?: boolean;
}
