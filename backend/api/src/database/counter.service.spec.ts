import { INestApplication } from '@nestjs/common';
import { MongooseModule, getModelToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Model } from 'mongoose';
import { CounterService } from './counter.service';
import { Counter, CounterSchema } from './schemas/counter.schema';
import {
  DocumentSequence,
  DocumentSequenceSchema,
} from './schemas/document-sequence.schema';

describe('CounterService monthly numbering & concurrency', () => {
  let mongod: MongoMemoryServer;
  let moduleRef: TestingModule;
  let counterService: CounterService;
  let seqModel: Model<DocumentSequence>;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    moduleRef = await Test.createTestingModule({
      imports: [
        MongooseModule.forRoot(mongod.getUri()),
        MongooseModule.forFeature([
          { name: Counter.name, schema: CounterSchema },
          { name: DocumentSequence.name, schema: DocumentSequenceSchema },
        ]),
      ],
      providers: [CounterService],
    }).compile();

    counterService = moduleRef.get(CounterService);
    seqModel = moduleRef.get(getModelToken(DocumentSequence.name));
    await seqModel.ensureIndexes();
  }, 60000);

  afterAll(async () => {
    await moduleRef?.close();
    if (mongod) await mongod.stop();
  });

  it('allocates independent monthly sequences and resets cleanly across IST month boundaries', async () => {
    // 2026-11-30T18:29:00Z = 2026-11-30 23:59 IST (NOV 2026)
    const novIstEnd = new Date('2026-11-30T18:29:00.000Z');
    // 2026-11-30T18:31:00Z = 2026-12-01 00:01 IST (DEC 2026)
    const decIstStart = new Date('2026-11-30T18:31:00.000Z');

    const invNov1 = await counterService.nextMonthlyDocumentNumber('INV', novIstEnd);
    const invNov2 = await counterService.nextMonthlyDocumentNumber('INV', novIstEnd);
    const quoNov1 = await counterService.nextMonthlyDocumentNumber('QUO', novIstEnd);
    const invDec1 = await counterService.nextMonthlyDocumentNumber('INV', decIstStart);

    expect(invNov1.documentNumber).toBe('LCW-INV-NOV-2026-0001');
    expect(invNov2.documentNumber).toBe('LCW-INV-NOV-2026-0002');
    expect(quoNov1.documentNumber).toBe('LCW-QUO-NOV-2026-0001');
    expect(invDec1.documentNumber).toBe('LCW-INV-DEC-2026-0001');
  });

  it('guarantees zero duplicate numbers under concurrent issuance', async () => {
    const issueDate = new Date('2026-08-15T10:00:00.000Z');
    const results = await Promise.all(
      Array.from({ length: 15 }, () =>
        counterService.nextMonthlyDocumentNumber('RCP', issueDate),
      ),
    );
    const numbers = results.map((r) => r.documentNumber);
    const unique = new Set(numbers);
    expect(unique.size).toBe(15);
    expect(numbers).toContain('LCW-RCP-AUG-2026-0001');
    expect(numbers).toContain('LCW-RCP-AUG-2026-0015');
  });
});
