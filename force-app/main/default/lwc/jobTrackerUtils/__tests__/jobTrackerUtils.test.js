import {
    STATUSES, allowedTransitions, parseDate, formatDate, relativeDay, daysFromToday, reduceError, csvCell
} from 'c/jobTrackerUtils';

const isoDay = (offset) => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

describe('c/jobTrackerUtils', () => {
    it('reads date-only strings as local dates', () => {
        const date = parseDate('2025-01-15');
        expect([date.getFullYear(), date.getMonth(), date.getDate(), date.getHours()]).toEqual([2025, 0, 15, 0]);
        expect(formatDate('2025-01-15')).toBe('Jan 15');
        expect(formatDate(null)).toBe('');
        expect(parseDate('nonsense')).toBeNull();
    });

    it('describes days relative to today', () => {
        expect(relativeDay(isoDay(0))).toBe('Today');
        expect(relativeDay(isoDay(1))).toBe('Tomorrow');
        expect(relativeDay(isoDay(-1))).toBe('Yesterday');
        expect(relativeDay(isoDay(3))).toBe('In 3 days');
        expect(relativeDay(isoDay(-7))).toBe('1 week ago');
        expect(relativeDay(isoDay(-65))).toBe('2 months ago');
        expect(daysFromToday(isoDay(-4))).toBe(-4);
    });

    it('mirrors the status progression validation rule', () => {
        expect(allowedTransitions('Closed')).toEqual(['Applied']);
        expect(allowedTransitions('Accepted')).toEqual(['Closed']);
        expect(allowedTransitions('Applied')).not.toContain('Negotiating');
        expect(allowedTransitions('Interviewing')).toEqual(STATUSES.filter((s) => s !== 'Interviewing'));
    });

    it('prefers specific UI API messages over the generic one', () => {
        const error = {
            body: { message: 'An error occurred', output: { fieldErrors: { Status__c: [{ message: 'Bad status' }] } } }
        };
        expect(reduceError(error)).toBe('Bad status');
        expect(reduceError({ body: { message: 'Apex failed' } })).toBe('Apex failed');
        expect(reduceError(undefined, 'Fallback')).toBe('Fallback');
    });

    it('escapes CSV quotes and formulas', () => {
        expect(csvCell('Smith "&" Co')).toBe('"Smith ""&"" Co"');
        expect(csvCell('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"');
        expect(csvCell(null)).toBe('""');
        expect(csvCell(-5)).toBe('"-5"');
    });
});
