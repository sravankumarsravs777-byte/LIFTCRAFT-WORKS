import { Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CounterService } from './counter.service';
import { Counter, CounterSchema } from './schemas/counter.schema';
import {
  DocumentSequence,
  DocumentSequenceSchema,
} from './schemas/document-sequence.schema';
import { TransactionService } from './transaction.service';

@Global()
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Counter.name, schema: CounterSchema },
      { name: DocumentSequence.name, schema: DocumentSequenceSchema },
    ]),
  ],
  providers: [CounterService, TransactionService],
  exports: [CounterService, TransactionService, MongooseModule],
})
export class DatabaseModule {}
