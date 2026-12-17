import { IsBoolean } from 'class-validator';

export class IdProofViewDto {
  @IsBoolean()
  enabled!: boolean;
}
