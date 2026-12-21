import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { MongooseModule } from '@nestjs/mongoose';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AmcModule } from './amc/amc.module';
import { AgreementsModule } from './agreements/agreements.module';
import { AuditLogsModule } from './audit-logs/audit-logs.module';
import { AuthModule } from './auth/auth.module';
import { CommonModule } from './common/common.module';
import { GlobalExceptionFilter } from './common/filters/http-exception.filter';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { PermissionsGuard } from './common/guards/permissions.guard';
import { VerifiedTechnicianGuard } from './common/guards/verified-technician.guard';
import { ResponseInterceptor } from './common/interceptors/response.interceptor';
import { getAppConfig, validateEnv } from './config/env.config';
import { CustomersModule } from './customers/customers.module';
import { DatabaseModule } from './database/database.module';
import { DocumentsModule } from './documents/documents.module';
import { EnquiriesModule } from './enquiries/enquiries.module';
import { IntegrationsModule } from './integrations/integrations.module';
import { FinanceModule } from './finance/finance.module';
import { GpsModule } from './gps/gps.module';
import { HealthController } from './health.controller';
import { JobsModule } from './jobs/jobs.module';
import { MaterialsModule } from './materials/materials.module';
import { MediaModule } from './media/media.module';
import { PipelineModule } from './pipeline/pipeline.module';
import { ProcurementModule } from './procurement/procurement.module';
import { NotificationsModule } from './notifications/notifications.module';
import { ProjectsModule } from './projects/projects.module';
import { QuotationsModule } from './quotations/quotations.module';
import { ReportsModule } from './reports/reports.module';
import { SettingsModule } from './settings/settings.module';
import { PdfModule } from './common/pdf/pdf.module';
import { SitesModule } from './sites/sites.module';
import { SyncModule } from './sync/sync.module';
import { TechnicianPaymentsModule } from './technician-payments/technician-payments.module';
import { TechniciansModule } from './technicians/technicians.module';
import { UploadsModule } from './uploads/uploads.module';
import { UsersModule } from './users/users.module';
import { VerificationModule } from './verification/verification.module';
import { WebsiteCmsModule } from './website-cms/website-cms.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env'],
      validate: validateEnv,
    }),
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        limit: 120,
      },
    ]),
    MongooseModule.forRootAsync({
      useFactory: () => {
        const cfg = getAppConfig();
        return {
          uri: cfg.mongodbUri,
          ...(cfg.mongodbDbName ? { dbName: cfg.mongodbDbName } : {}),
          serverSelectionTimeoutMS: 10000,
          connectTimeoutMS: 10000,
        };
      },
    }),
    CommonModule,
    DatabaseModule,
    AuditLogsModule,
    UsersModule,
    NotificationsModule,
    UploadsModule,
    SettingsModule,
    PdfModule,
    TechniciansModule,
    VerificationModule,
    AuthModule,
    CustomersModule,
    EnquiriesModule,
    IntegrationsModule,
    QuotationsModule,
    ProjectsModule,
    AmcModule,
    AgreementsModule,
    FinanceModule,
    SitesModule,
    JobsModule,
    GpsModule,
    MaterialsModule,
    MediaModule,
    ReportsModule,
    DocumentsModule,
    PipelineModule,
    ProcurementModule,
    TechnicianPaymentsModule,
    SyncModule,
    WebsiteCmsModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
    { provide: APP_GUARD, useClass: VerifiedTechnicianGuard },
    { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
    { provide: APP_FILTER, useClass: GlobalExceptionFilter },
  ],
})
export class AppModule {}
