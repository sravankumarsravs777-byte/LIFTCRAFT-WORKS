import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { LCW_BRAND } from '@lcw/shared';
import { Public } from './common/decorators/auth.decorators';

@ApiTags('Health')
@Controller('health')
export class HealthController {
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
}
