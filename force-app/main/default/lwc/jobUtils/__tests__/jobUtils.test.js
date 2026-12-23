import {
    STATUSES,
    canMoveStatus,
    csvCell,
    dateFromToday,
    daysFromToday,
    errorMessage,
    formatDate,
    formatPercent,
    formatTime,
    fromUserTime,
    relativeDay,
    toUserTime
} from 'c/jobUtils';

jest.mock('@salesforce/i18n/timeZone', () => ({ default: 'America/New_York' }), { virtual: true });

// 11:30 AM on March 10 in New York
const NOW = new Date('2026-03-10T15:30:00Z');

describe('c-job-utils', () => {
    it('allows only the moves the validation rule accepts', () => {
        const targets = (from) => STATUSES.filter((to) => canMoveStatus(from, to));
        expect(targets('Closed')).toEqual(['Applied']);
        expect(targets('Accepted')).toEqual(['Closed']);
        expect(targets('Interviewing')).toContain('Negotiating');
        expect(targets('Applied')).not.toContain('Negotiating');
        expect(targets('Saved')).not.toContain('Saved');
    });

    it('shows date-only values on the right day in any time zone', () => {
        expect(formatDate('2026-03-01')).toBe('Mar 1, 2026');
        expect(formatDate(null)).toBe('');
    });

    it('counts calendar days rather than 24-hour periods', () => {
        expect(daysFromToday('2026-03-11T12:00:00Z', NOW)).toBe(1);
        expect(daysFromToday('2026-03-10', NOW)).toBe(0);
    });

    it("uses the user's Salesforce time zone, not the browser's", () => {
        expect(formatTime('2026-03-11T01:00:00Z')).toBe('9:00 PM');
        expect(formatDate('2026-03-11T01:00:00Z')).toBe('Mar 10, 2026');
        expect(daysFromToday('2026-03-11T01:00:00Z', NOW)).toBe(0);
        expect(toUserTime('2026-01-15T15:00:00Z').getHours()).toBe(10);
    });

    it.each([
        ['winter', new Date(2026, 0, 15, 10), '2026-01-15T15:00:00.000Z'],
        ['summer', new Date(2026, 6, 15, 10), '2026-07-15T14:00:00.000Z'],
        ['the day clocks change', new Date(2026, 2, 8, 10), '2026-03-08T14:00:00.000Z']
    ])('converts wall-clock times back to instants in %s', (_, wall, iso) => {
        expect(fromUserTime(wall)).toBe(iso);
    });

    it.each([
        ['2026-03-10', 'Today'],
        ['2026-03-11', 'Tomorrow'],
        ['2026-03-13', 'In 3 days'],
        ['2026-03-09', 'Yesterday'],
        ['2026-03-05', '5 days ago'],
        ['2026-03-01', '1 week ago'],
        ['2026-01-01', '2 months ago']
    ])('describes %s as %s', (date, expected) => {
        expect(relativeDay(date, NOW)).toBe(expected);
    });

    it("counts dates from the user's today", () => {
        // Still March 10 in New York, already March 11 in UTC
        const lateEvening = new Date('2026-03-11T02:00:00Z');
        expect(dateFromToday(0, lateEvening)).toBe('2026-03-10');
        expect(dateFromToday(30, lateEvening)).toBe('2026-04-09');
    });

    it('rounds percentages to one decimal', () => {
        expect(formatPercent(33.3333333)).toBe('33.3%');
        expect(formatPercent(undefined)).toBe('0%');
    });

    it('escapes CSV cells and neutralizes formulas', () => {
        expect(csvCell('Say "hi", Inc')).toBe('"Say ""hi"", Inc"');
        expect(csvCell('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"');
        expect(csvCell(-5)).toBe('"-5"');
        expect(csvCell(null)).toBe('""');
    });

    it('prefers validation messages over the generic one', () => {
        const error = {
            body: { message: 'Generic', output: { errors: [], fieldErrors: { Status__c: [{ message: 'Bad move' }] } } }
        };
        expect(errorMessage(error)).toBe('Bad move');
        expect(errorMessage({ body: { message: 'Generic' } })).toBe('Generic');
        expect(errorMessage(undefined, 'Fallback')).toBe('Fallback');
    });
});
