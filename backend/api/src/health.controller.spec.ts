import { Test, TestingModule } from '@nestjs/testing';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  let controller: HealthController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [HealthController],
    }).compile();

    controller = module.get<HealthController>(HealthController);
  });

  it('returns healthy LCW service metadata', () => {
    const result = controller.getHealth();
    expect(result.success).toBe(true);
    expect(result.data.shortName).toBe('LCW');
    expect(result.data.status).toBe('ok');
  });
});
