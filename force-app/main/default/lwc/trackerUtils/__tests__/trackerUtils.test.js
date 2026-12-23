import {
    allowedNextStatuses,
    calculateTakeHome,
    daysFromToday,
    errorMessage,
    formatDay,
    parseDay,
    relativeDay,
    toDayValue
} from 'c/trackerUtils';

const fromToday = (days) => {
    const date = new Date();
    date.setDate(date.getDate() + days);
    return date;
};

describe('c-tracker-utils', () => {
    it('reads a Salesforce date as that calendar day in every time zone', () => {
        const day = parseDay('2026-12-13');
        expect([day.getFullYear(), day.getMonth(), day.getDate()]).toEqual([2026, 11, 13]);
        expect(formatDay('2026-12-13')).toBe('Dec 13');
        expect(toDayValue(day)).toBe('2026-12-13');
        expect(formatDay(undefined)).toBe('');
    });

    it('describes days relative to today', () => {
        expect(daysFromToday(fromToday(-3))).toBe(-3);
        expect(relativeDay(fromToday(0))).toBe('Today');
        expect(relativeDay(fromToday(1))).toBe('Tomorrow');
        expect(relativeDay(fromToday(5))).toBe('In 5 days');
        expect(relativeDay(fromToday(-1))).toBe('Yesterday');
        expect(relativeDay(fromToday(-8))).toBe('1 week ago');
        expect(relativeDay(fromToday(-65))).toBe('2 months ago');
    });

    it('only allows moves the status validation rule accepts', () => {
        expect(allowedNextStatuses('Closed')).toEqual(['Applied']);
        expect(allowedNextStatuses('Accepted')).toEqual(['Closed']);
        expect(allowedNextStatuses('Applied')).not.toContain('Negotiating');
        expect(allowedNextStatuses('Interviewing')).toContain('Negotiating');
    });

    it('calculates take-home pay with marginal brackets', () => {
        // Taxable 83,900: 1,240 + 4,560 + 33,500 at 22%
        const result = calculateTakeHome(100000);
        expect(result.federalTax).toBe(13170);
        expect(result.socialSecurityTax).toBe(6200);
        expect(result.medicareTax).toBe(1450);
        expect(result.takeHomeYearly).toBe(79180);
    });

    // JobApplicationTriggerTest.testTriggerAgreesWithSalaryCalculator asserts the same amounts
    // for saved records. Change both together. 75,010 lands on half a cent of Medicare tax.
    it.each([
        [75010, 61599.53],
        [100000, 79180.00],
        [120000, 93250.00],
        [200000, 148927.00]
    ])('matches the pay saved on a record for a salary of %d', (salary, takeHome) => {
        expect(calculateTakeHome(salary).takeHomeYearly).toBe(takeHome);
    });

    it('stops Social Security at the wage base and handles low or missing salaries', () => {
        expect(calculateTakeHome(500000).socialSecurityTax).toBe(11439);
        expect(calculateTakeHome(10000).federalTax).toBe(0);
        expect(calculateTakeHome(null).takeHomeYearly).toBe(0);
    });

    it('prefers the validation message in an error', () => {
        const error = {
            body: {
                message: 'An error occurred',
                output: { errors: [], fieldErrors: { Status__c: [{ message: 'Invalid status change.' }] } }
            }
        };
        expect(errorMessage(error)).toBe('Invalid status change.');
        expect(errorMessage({ body: { message: 'No access' } })).toBe('No access');
        expect(errorMessage(undefined, 'Oops')).toBe('Oops');
    });
});
