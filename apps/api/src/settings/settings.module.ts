import { Module } from '@nestjs/common';
import { EmployeesModule } from '../employees/employees.module';
import { SettingsController } from './settings.controller';
import { SettingsService } from './settings.service';

@Module({
  imports: [EmployeesModule],
  controllers: [SettingsController],
  providers: [SettingsService],
})
export class SettingsModule {}
