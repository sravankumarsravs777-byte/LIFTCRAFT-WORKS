import { Global, Logger, Module, OnModuleInit } from '@nestjs/common';
import { InjectConnection, MongooseModule } from '@nestjs/mongoose';
import { Connection } from 'mongoose';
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
export class DatabaseModule implements OnModuleInit {
  private readonly logger = new Logger(DatabaseModule.name);

  constructor(
    @InjectConnection() private readonly connection: Connection,
  ) {}

  onModuleInit() {
    if (this.connection.readyState === 1) {
      this.logger.log(
        `MongoDB connection established (database: ${this.connection.name || 'default'}).`,
      );
    }

    this.connection.on('connected', () => {
      this.logger.log(
        `MongoDB connection established (database: ${this.connection.name || 'default'}).`,
      );
    });

    this.connection.on('disconnected', () => {
      this.logger.warn('MongoDB connection disconnected.');
    });

    this.connection.on('error', (err: Error) => {
      this.logger.error(`MongoDB connection error: ${err.message}`);
    });
  }
}
