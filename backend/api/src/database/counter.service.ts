import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  formatLcwCode,
  formatMonthlyLcwCode,
  getBusinessMonthYear,
} from '@lcw/shared';
import * as crypto from 'crypto';
import { ClientSession, Model } from 'mongoose';
import { Counter, CounterDocument } from './schemas/counter.schema';
import {
  DocumentSequence,
  DocumentSequenceDocument,
} from './schemas/document-sequence.schema';

@Injectable()
export class CounterService {
  constructor(
    @InjectModel(Counter.name)
    private readonly counterModel: Model<CounterDocument>,
    @InjectModel(DocumentSequence.name)
    private readonly documentSequenceModel: Model<DocumentSequenceDocument>,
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

  createDraftReference(documentType: string): string {
    const typeCode = documentType.trim().toUpperCase().replace(/^LCW-/, '');
    const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
    return `DRAFT-${typeCode}-${suffix}`;
  }

  /**
   * Atomically allocates LCW-{DOCUMENT_TYPE}-{MMM}-{YYYY}-{SEQUENCE} using
   * Asia/Kolkata calendar month/year. Retries once if simultaneous first-of-month
   * upsert triggers duplicate-key race on { documentType, month, year }.
   */
  async nextMonthlyDocumentNumber(
    documentType: string,
    issueDate: Date = new Date(),
    session?: ClientSession,
  ): Promise<{
    documentNumber: string;
    sequenceNumber: number;
    month: number;
    year: number;
  }> {
    const normalizedType = documentType.trim().toUpperCase().replace(/^LCW-/, '');
    const { month, year } = getBusinessMonthYear(issueDate);

    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const doc = await this.documentSequenceModel.findOneAndUpdate(
          { documentType: normalizedType, month, year },
          { $inc: { lastSequenceNumber: 1 } },
          { new: true, upsert: true, session },
        );
        const seq = doc.lastSequenceNumber;
        return {
          documentNumber: formatMonthlyLcwCode(normalizedType, seq, issueDate),
          sequenceNumber: seq,
          month,
          year,
        };
      } catch (err: unknown) {
        if ((err as { code?: number })?.code === 11000 && attempt < 2) {
          continue;
        }
        throw err;
      }
    }

    throw new Error(`Failed to allocate sequence for ${normalizedType}`);
  }
}
