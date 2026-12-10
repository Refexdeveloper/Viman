import { Module } from '@nestjs/common';
import { EmployeeSyncService } from './employee-sync.service';
import { EmployeesController } from './employees.controller';
import { EmployeesService } from './employees.service';

@Module({
  controllers: [EmployeesController],
  providers: [EmployeesService, EmployeeSyncService],
  exports: [EmployeeSyncService],
})
export class EmployeesModule {}