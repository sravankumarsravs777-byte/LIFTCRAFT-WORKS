import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { formatLcwCode } from '@lcw/shared';
import { ClientSession, Model } from 'mongoose';
import { Counter, CounterDocument } from './schemas/counter.schema';

@Injectable()
export class CounterService {
  constructor(
    @InjectModel(Counter.name)
    private readonly counterModel: Model<CounterDocument>,
  ) {}

  async nextCode(
    key: string,
    prefix: string,
    session?: ClientSession,
  ): Promise<string> {
    const doc = await this.counterModel.findOneAndUpdate(
      { _id: key },
      { $inc: { seq: 1 } },
      { new: true, upsert: true, session },
    );
    return formatLcwCode(prefix, doc.seq);
  }
}
