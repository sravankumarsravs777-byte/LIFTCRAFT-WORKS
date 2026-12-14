import {
  buildFollowUpPayload,
  formatFollowUpLoggedAt,
  formatNextFollowUpDate,
  getFollowUpDisplayNote,
  parseValidIsoOrDate,
  serializeFollowUpDateInputToUtcIso,
} from './follow-up-utils';

describe('CRM Enquiry Follow-Up Utilities', () => {
  test('preserves the entered follow-up note verbatim without overwriting it', () => {
    const entered = '  Customer requested lift shaft inspection on Friday\nCall at 4 PM  ';
    const payload = buildFollowUpPayload(entered);
    expect(payload.note).toBe(entered);
    expect(getFollowUpDisplayNote({ note: entered })).toBe(entered);
  });

  test('rejects blank or too-short follow-up notes', () => {
    expect(() => buildFollowUpPayload('   ')).toThrow(
      'Follow-up note must be at least 2 characters.',
    );
    expect(() => buildFollowUpPayload('a')).toThrow(
      'Follow-up note must be at least 2 characters.',
    );
  });

  test('validates and serializes YYYY-MM-DD and ISO datetime inputs to UTC ISO 8601', () => {
    const dateIso = serializeFollowUpDateInputToUtcIso('2026-12-20');
    expect(dateIso).toBeDefined();
    expect(dateIso?.endsWith('Z')).toBe(true);
    expect(new Date(dateIso!).toLocaleDateString('en-IN')).toBe(
      new Date(2026, 11, 20, 0, 0, 0, 0).toLocaleDateString('en-IN'),
    );

    const utcIso = serializeFollowUpDateInputToUtcIso('2026-12-20T10:30:00.000Z');
    expect(utcIso).toBe('2026-12-20T10:30:00.000Z');

    const payload = buildFollowUpPayload(
      'Shared AMC quotation PDF',
      '2026-12-20',
    );
    expect(payload.nextFollowUpDate).toBe(dateIso);
    expect(payload.nextFollowUpAt).toBe(dateIso);
  });

  test('rejects invalid and rolled-over calendar dates', () => {
    expect(() => serializeFollowUpDateInputToUtcIso('not-a-date')).toThrow(
      'Please enter a valid follow-up date.',
    );
    expect(() => serializeFollowUpDateInputToUtcIso('2026-02-30')).toThrow(
      'Please enter a valid follow-up date.',
    );
    expect(() => serializeFollowUpDateInputToUtcIso('2026-02-29')).toThrow(
      'Please enter a valid follow-up date.',
    );
    expect(() => serializeFollowUpDateInputToUtcIso('2026-13-01')).toThrow(
      'Please enter a valid follow-up date.',
    );
    expect(parseValidIsoOrDate('2026-02-30')).toBeNull();
  });

  test('formats loggedAt / createdAt / addedAt in local timezone without returning Invalid Date', () => {
    const iso = '2026-12-12T10:15:00.000Z';
    const expected = new Date(iso).toLocaleString('en-US');

    expect(formatFollowUpLoggedAt({ loggedAt: iso }, 'en-US')).toBe(expected);
    expect(formatFollowUpLoggedAt({ createdAt: iso }, 'en-US')).toBe(expected);
    expect(formatFollowUpLoggedAt({ addedAt: iso }, 'en-US')).toBe(expected);
    expect(formatFollowUpLoggedAt({ note: 'Legacy' }, 'en-US')).toBe(
      'Date unavailable',
    );
    expect(
      formatFollowUpLoggedAt({ loggedAt: 'not-a-date' }, 'en-US'),
    ).toBe('Date unavailable');
  });

  test('formats nextFollowUpDate / nextFollowUpAt cleanly and ignores invalid stored dates', () => {
    const iso = '2026-12-25T12:00:00.000Z';
    const expected = new Date(iso).toLocaleDateString('en-US');

    expect(formatNextFollowUpDate({ nextFollowUpDate: iso }, 'en-US')).toBe(
      expected,
    );
    expect(formatNextFollowUpDate({ nextFollowUpAt: iso }, 'en-US')).toBe(
      expected,
    );
    expect(
      formatNextFollowUpDate({ nextFollowUpDate: 'invalid' }, 'en-US'),
    ).toBeNull();
    expect(formatNextFollowUpDate({}, 'en-US')).toBeNull();
  });
});
