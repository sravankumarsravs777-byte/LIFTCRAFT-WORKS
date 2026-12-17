import {
  Controller,
  Get,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { ApiTags } from '@nestjs/swagger';
import { LCW_BRAND } from '@lcw/shared';
import { Connection } from 'mongoose';
import { Public } from './common/decorators/auth.decorators';
import { getAppConfig } from './config/env.config';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(
    @Optional() @InjectConnection() private readonly connection?: Connection,
  ) {}

  @Public()
  @Get()
  getHealth() {
    return {
      success: true,
      data: {
        service: 'liftcraft-works-api',
        company: LCW_BRAND.COMPANY_NAME,
        shortName: LCW_BRAND.SHORT_NAME,
        status: 'ok',
      },
      timestamp: new Date().toISOString(),
    };
  }

  @Public()
  @Get('live')
  getLiveness() {
    return this.getHealth();
  }

  @Public()
  @Get('ready')
  async getReadiness() {
    const connected = await this.isDatabaseReady();
    if (!connected) {
      throw new ServiceUnavailableException({
        status: 'not_ready',
        checks: { database: 'down' },
      });
    }

    let storage = process.env.STORAGE_DRIVER || 'local';
    try {
      storage = getAppConfig().storageDriver;
    } catch {
      storage = process.env.STORAGE_DRIVER || 'local';
    }

    return {
      success: true,
      data: {
        service: 'liftcraft-works-api',
        status: 'ready',
        checks: { database: 'up', storage },
      },
      timestamp: new Date().toISOString(),
    };
  }

  private async isDatabaseReady(): Promise<boolean> {
    if (!this.connection || this.connection.readyState !== 1 || !this.connection.db) {
      return false;
    }
    try {
      await this.connection.db.admin().ping();
      return true;
    } catch {
      return false;
    }
  }
}
