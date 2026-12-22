import {
    csvCell,
    daysFromToday,
    formatDate,
    formatPercent,
    reduceError,
    relativeDay,
    toStatusBars
} from 'c/trackerUtils';

describe('c-tracker-utils', () => {
    it('keeps date-only values on their own calendar day', () => {
        expect(formatDate('2026-01-05')).toBe('Jan 5');
    });

    it('counts calendar days rather than 24 hour blocks', () => {
        const lateEvening = new Date(2026, 0, 5, 23, 30);
        expect(daysFromToday('2026-01-06', lateEvening)).toBe(1);
        expect(relativeDay('2026-01-06', lateEvening)).toBe('Tomorrow');
        expect(relativeDay('2026-01-04', lateEvening)).toBe('Yesterday');
        expect(relativeDay('2025-12-29', lateEvening)).toBe('7 days ago');
    });

    it('rounds percentages', () => {
        expect(formatPercent(33.333333)).toBe('33.3%');
        expect(formatPercent(undefined)).toBe('0%');
    });

    it('escapes quotes and neutralises spreadsheet formulas', () => {
        expect(csvCell('Say "hi"')).toBe('"Say ""hi"""');
        expect(csvCell('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"');
        expect(csvCell(-5)).toBe('"-5"');
        expect(csvCell(null)).toBe('""');
    });

    it('prefers field and validation-rule messages over the generic one', () => {
        expect(
            reduceError({
                body: {
                    message: 'An error occurred while trying to update the record.',
                    output: { fieldErrors: { Status__c: [{ message: 'Invalid status change.' }] } }
                }
            })
        ).toBe('Invalid status change.');
        expect(reduceError(new Error('Offline'))).toBe('Offline');
    });

    it('scales bars to the largest status', () => {
        const [applied, closed] = toStatusBars([
            { label: 'Applied', count: 3 },
            { label: 'Closed', count: 1 }
        ]);
        expect(applied.barStyle).toContain('width: 100%');
        expect(applied.share).toBe('75%');
        expect(closed.share).toBe('25%');
    });
});
