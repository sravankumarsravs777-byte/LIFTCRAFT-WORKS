import { Controller, Get } from '@nestjs/common';
import { LCW_BRAND } from '@lcw/shared';

@Controller('health')
export class HealthController {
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
