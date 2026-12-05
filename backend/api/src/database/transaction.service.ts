import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { ClientSession, Connection } from 'mongoose';

@Injectable()
export class TransactionService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
  ) {}

  async supportsTransactions(): Promise<boolean> {
    if (this.connection.readyState !== 1 || !this.connection.db) {
      return false;
    }
    try {
      const hello = await this.connection.db.admin().command({ hello: 1 });
      return Boolean(hello?.setName) || hello?.msg === 'isdbgrid';
    } catch {
      return false;
    }
  }

  async run<T>(work: (session?: ClientSession) => Promise<T>): Promise<T> {
    const supported = await this.supportsTransactions();
    if (!supported) {
      return work(undefined);
    }

    const session = await this.connection.startSession();
    try {
      let result!: T;
      await session.withTransaction(async () => {
        result = await work(session);
      });
      return result;
    } finally {
      await session.endSession();
    }
  }
}
