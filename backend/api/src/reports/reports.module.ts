import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AmcModule } from '../amc/amc.module';
import {
  Assignment,
  AssignmentSchema,
} from '../assignments/assignment.schema';
import { AuditLog, AuditLogSchema } from '../audit-logs/audit-log.schema';
import { Customer, CustomerSchema } from '../customers/customer.schema';
import { Enquiry, EnquirySchema } from '../enquiries/enquiry.schema';
import { FinanceModule } from '../finance/finance.module';
import { GpsCheckin, GpsCheckinSchema } from '../gps/gps-checkin.schema';
import { Job, JobSchema } from '../jobs/job.schema';
import {
  MaterialRequest,
  MaterialRequestSchema,
} from '../materials/schemas/material-request.schema';
import { Project, ProjectSchema } from '../projects/project.schema';
import { Site, SiteSchema } from '../sites/site.schema';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';
import {
  SiteProgress,
  SiteProgressSchema,
} from './schemas/site-progress.schema';
import { SiteReport, SiteReportSchema } from './schemas/site-report.schema';

@Module({
  imports: [
    AmcModule,
    FinanceModule,
    MongooseModule.forFeature([
      { name: SiteProgress.name, schema: SiteProgressSchema },
      { name: SiteReport.name, schema: SiteReportSchema },
      { name: Assignment.name, schema: AssignmentSchema },
      { name: Job.name, schema: JobSchema },
      { name: Site.name, schema: SiteSchema },
      { name: Project.name, schema: ProjectSchema },
      { name: Customer.name, schema: CustomerSchema },
      { name: Enquiry.name, schema: EnquirySchema },
      { name: MaterialRequest.name, schema: MaterialRequestSchema },
      { name: GpsCheckin.name, schema: GpsCheckinSchema },
      { name: AuditLog.name, schema: AuditLogSchema },
    ]),
  ],
  controllers: [ReportsController],
  providers: [ReportsService],
  exports: [ReportsService, MongooseModule],
})
export class ReportsModule {}
