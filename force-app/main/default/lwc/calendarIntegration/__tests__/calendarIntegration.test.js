import { createElement } from 'lwc';
import CalendarIntegration from 'c/calendarIntegration';
import { createRecord, getRecord } from 'lightning/uiRecordApi';
import getUpcomingInterviews from '@salesforce/apex/InterviewCalendarService.getUpcomingInterviews';
import findConflicts from '@salesforce/apex/InterviewCalendarService.findConflicts';

// Run in the machine's own time zone, so local Dates in these tests are also the user's times
jest.mock(
    '@salesforce/i18n/timeZone',
    () => ({ default: Intl.DateTimeFormat().resolvedOptions().timeZone }),
    { virtual: true }
);
jest.mock(
    '@salesforce/apex/InterviewCalendarService.getUpcomingInterviews',
    () => {
        const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
        return { default: createApexTestWireAdapter(jest.fn()) };
    },
    { virtual: true }
);
jest.mock(
    '@salesforce/apex/InterviewCalendarService.getPastInterviews',
    () => {
        const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
        return { default: createApexTestWireAdapter(jest.fn()) };
    },
    { virtual: true }
);
jest.mock('@salesforce/apex/InterviewCalendarService.findConflicts', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex', () => ({ refreshApex: jest.fn(() => Promise.resolve()) }), { virtual: true });

const flush = () => new Promise((resolve) => setTimeout(resolve));

/** A future date with the given weekday (0 = Sunday) and hour */
function future(weekday, hour) {
    const date = new Date();
    date.setDate(date.getDate() + 7 + ((weekday - date.getDay() + 7) % 7));
    date.setHours(hour, 0, 0, 0);
    return date.toISOString();
}

async function create(props = {}) {
    const element = createElement('c-calendar-integration', { is: CalendarIntegration });
    Object.assign(element, props);
    document.body.appendChild(element);
    await flush();
    return element;
}

const $ = (element, selector) => element.shadowRoot.querySelector(selector);
const change = (element, selector, value) => {
    $(element, selector).dispatchEvent(new CustomEvent('change', { detail: { value } }));
    return flush();
};

describe('c-calendar-integration', () => {
    beforeEach(() => {
        findConflicts.mockResolvedValue([]);
        createRecord.mockResolvedValue({ id: '00U1' });
    });

    afterEach(() => {
        document.body.replaceChildren();
        jest.clearAllMocks();
    });

    it('checks the real calendar as soon as a time is chosen', async () => {
        const element = await create();
        const start = future(3, 10);
        await change(element, '.start', start);
        const end = new Date(new Date(start).getTime() + 3600000).toISOString();
        expect(findConflicts).toHaveBeenCalledWith({ startTime: start, endTime: end });
        expect($(element, '.message-success')).not.toBeNull();
    });

    it('lists overlapping events', async () => {
        const start = future(3, 10);
        findConflicts.mockResolvedValue([{ id: 'e1', subject: 'Dentist', startTime: start, endTime: future(3, 11) }]);
        const element = await create();
        await change(element, '.start', start);
        expect($(element, '.message-error').textContent).toContain('Dentist, 10:00 AM – 11:00 AM');
        expect($(element, '.message-success')).toBeNull();
    });

    it('ignores a slow check for a time that has since changed', async () => {
        let finishFirst;
        findConflicts.mockReturnValueOnce(new Promise((resolve) => (finishFirst = resolve)));
        const element = await create();
        await change(element, '.start', future(3, 10));
        await change(element, '.start', future(3, 14));
        finishFirst([{ id: 'e1', subject: 'Old', startTime: future(3, 10), endTime: future(3, 11) }]);
        await flush();
        expect($(element, '.message-error')).toBeNull();
        expect($(element, '.message-success')).not.toBeNull();
    });

    it.each([
        ['weekends', 6, 10, 'Monday to Friday'],
        ['evenings', 3, 19, '8:00 AM and 6:00 PM']
    ])('rejects %s, as the server does', async (_, weekday, hour, message) => {
        const element = await create();
        await change(element, '.start', future(weekday, hour));
        expect($(element, '[role="alert"]').textContent).toContain(message);
        $(element, '.schedule').click();
        await flush();
        expect(createRecord).not.toHaveBeenCalled();
    });

    it('requires a subject and time', async () => {
        const element = await create();
        $(element, '.schedule').click();
        await flush();
        expect($(element, '[role="alert"]').textContent).toContain('Enter a subject.');
        expect($(element, '[role="alert"]').textContent).toContain('Choose a start and end time.');
    });

    it('creates a linked event from a record page and resets the form', async () => {
        const element = await create({ recordId: 'a00000000000001' });
        expect($(element, 'lightning-record-picker')).toBeNull();
        getRecord.emit({
            fields: {
                Company_Name__c: { value: 'Acme' },
                Position_Title__c: { value: 'Developer' },
                Status__c: { value: 'Applied' }
            }
        });
        await flush();
        const start = future(3, 10);
        await change(element, '.start', start);
        $(element, '.schedule').click();
        await flush();
        expect(createRecord.mock.calls[0][0]).toMatchObject({
            apiName: 'Event',
            fields: {
                Subject: 'Interview - Developer at Acme',
                StartDateTime: start,
                WhatId: 'a00000000000001'
            }
        });
        expect($(element, '.start').value).toBe('');
    });

    it('keeps the form when the server rejects the event', async () => {
        createRecord.mockRejectedValue({ body: { message: 'Time conflict detected' } });
        const element = await create();
        await change(element, '.subject', 'Chat');
        await change(element, '.start', future(3, 10));
        $(element, '.schedule').click();
        await flush();
        expect($(element, '[role="alert"]').textContent).toContain('Time conflict detected');
        expect($(element, '.subject').value).toBe('Chat');
    });

    it('leaves taken slots out of the suggestions', async () => {
        const element = await create();
        const chips = () => [...element.shadowRoot.querySelectorAll('.chip')];
        expect(chips()).toHaveLength(8);
        const start = chips()[0].dataset.start;
        getUpcomingInterviews.emit([
            { id: 'e1', subject: 'Panel', startTime: start, endTime: new Date(+new Date(start) + 3600000).toISOString() }
        ]);
        await flush();
        expect(chips()).toHaveLength(7);
        expect(element.shadowRoot.textContent).toContain('Panel');
    });
});
