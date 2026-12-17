import { BadRequestException } from '@nestjs/common';
import { LeadStatus } from '@lcw/shared';
import { Types } from 'mongoose';
import {
  EnquiriesService,
  parseFollowUpDateInput,
  serializeEnquiryResponse,
} from './enquiries.service';

describe('EnquiriesService follow-up persistence & date handling', () => {
  const actorId = new Types.ObjectId().toString();
  const enquiryId = new Types.ObjectId().toString();

  function createServiceWithDoc(existingFollowUps: Array<Record<string, unknown>> = []) {
    const doc = {
      _id: enquiryId,
      enquiryCode: 'ENQ-2026-0001',
      leadStatus: LeadStatus.QUOTED,
      followUps: [...existingFollowUps],
      save: jest.fn().mockResolvedValue(undefined),
      toObject() {
        return {
          _id: this._id,
          enquiryCode: this.enquiryCode,
          leadStatus: this.leadStatus,
          followUps: this.followUps,
        };
      },
    };

    const enquiryModel = {
      findById: jest.fn().mockResolvedValue(doc),
    } as any;

    const service = new EnquiriesService(
      enquiryModel,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );

    return { service, doc };
  }

  it('saves entered follow-up note verbatim and sets ISO 8601 UTC loggedAt & nextFollowUpDate while preserving status and history', async () => {
    const priorEntry = {
      note: 'Initial site inspection scheduled',
      createdAt: new Date('2026-12-10T08:00:00.000Z'),
      createdBy: new Types.ObjectId(actorId),
    };
    const { service, doc } = createServiceWithDoc([priorEntry]);

    const exactNote = 'Customer confirmed passenger lift shaft dimensions on Call #2';
    const nextIso = '2026-12-22T09:30:00.000Z';

    const result = await service.addFollowUp(
      enquiryId,
      { note: exactNote, nextFollowUpDate: nextIso },
      actorId,
    );

    expect(doc.save).toHaveBeenCalledTimes(1);
    expect(result.leadStatus).toBe(LeadStatus.QUOTED);
    expect(result.followUps).toHaveLength(2);
    expect(result.followUps[0].note).toBe(priorEntry.note);
    expect(result.followUps[0].loggedAt).toBe('2026-12-10T08:00:00.000Z');

    const added = result.followUps[1];
    expect(added.note).toBe(exactNote);
    expect(typeof added.loggedAt).toBe('string');
    expect(added.loggedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(added.createdAt).toBe(added.loggedAt);
    expect(added.nextFollowUpDate).toBe(nextIso);
    expect(added.nextFollowUpAt).toBe(nextIso);
  });

  it('rejects invalid follow-up notes and invalid or overflowed dates', async () => {
    const { service } = createServiceWithDoc();

    await expect(
      service.addFollowUp(enquiryId, { note: '   ' }, actorId),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.addFollowUp(
        enquiryId,
        { note: 'Valid customer note', nextFollowUpDate: '2026-02-30' },
        actorId,
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.addFollowUp(
        enquiryId,
        { note: 'Valid customer note', nextFollowUpAt: 'not-a-date' },
        actorId,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('parses YYYY-MM-DD to UTC ISO Date and serializes legacy addedAt timestamps cleanly', () => {
    const parsed = parseFollowUpDateInput('2026-12-25');
    expect(parsed?.toISOString()).toBe('2026-12-25T00:00:00.000Z');

    const serialized = serializeEnquiryResponse({
      _id: enquiryId,
      followUps: [
        {
          note: 'Legacy worker entry',
          addedAt: new Date('2026-12-11T12:00:00.000Z'),
          nextFollowUpAt: new Date('2026-12-18T00:00:00.000Z'),
        },
      ],
    });

    expect(serialized.followUps[0].note).toBe('Legacy worker entry');
    expect(serialized.followUps[0].loggedAt).toBe('2026-12-11T12:00:00.000Z');
    expect(serialized.followUps[0].nextFollowUpDate).toBe('2026-12-18T00:00:00.000Z');
  });
});
