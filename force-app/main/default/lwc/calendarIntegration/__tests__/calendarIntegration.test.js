import { createElement } from 'lwc';
import CalendarIntegration from 'c/calendarIntegration';
import { createRecord, getRecord } from 'lightning/uiRecordApi';
import getConflicts from '@salesforce/apex/InterviewCalendarService.getConflicts';
import getUpcomingInterviews from '@salesforce/apex/InterviewCalendarService.getUpcomingInterviews';

jest.mock('@salesforce/apex/InterviewCalendarService.getConflicts', () => ({ default: jest.fn() }), { virtual: true });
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

const flushPromises = async () => {
    for (let i = 0; i < 5; i++) {
        // eslint-disable-next-line no-await-in-loop
        await Promise.resolve();
    }
};

const RECORD = {
    fields: {
        Company_Name__c: { value: 'Acme' },
        Position_Title__c: { value: 'Developer' },
        Status__c: { value: 'Interviewing' }
    }
};

describe('c-calendar-integration', () => {
    let element;

    beforeEach(async () => {
        // A Thursday, so the suggestions have to skip a weekend
        jest.useFakeTimers().setSystemTime(new Date(2026, 0, 8, 9, 0));
        createRecord.mockResolvedValue({ id: '00U000000000001' });
        getConflicts.mockResolvedValue([]);

        element = createElement('c-calendar-integration', { is: CalendarIntegration });
        element.recordId = 'a00000000000001';
        document.body.appendChild(element);
        getRecord.emit(RECORD);
        await flushPromises();
    });

    afterEach(() => {
        document.body.removeChild(element);
        jest.useRealTimers();
        jest.clearAllMocks();
    });

    const query = (selector) => element.shadowRoot.querySelector(selector);
    const queryAll = (selector) => [...element.shadowRoot.querySelectorAll(selector)];
    const click = async (label) => {
        queryAll('lightning-button').find((button) => button.label === label).click();
        await flushPromises();
    };
    const setTimes = async (start, end) => {
        const [startInput, endInput] = queryAll('lightning-input').filter((input) => input.type === 'datetime');
        startInput.value = start.toISOString();
        startInput.dispatchEvent(new CustomEvent('change'));
        endInput.value = end.toISOString();
        endInput.dispatchEvent(new CustomEvent('change'));
        await flushPromises();
    };
    const messages = () => queryAll('.validation-list h2').map((heading) => heading.textContent);

    it('fills in the subject from the job application', () => {
        expect(query('lightning-input').value).toBe('Interview - Developer at Acme');
    });

    it('suggests eight weekday slots', () => {
        const chips = queryAll('.suggestion-chip');
        expect(chips).toHaveLength(8);
        chips.forEach((chip) => {
            expect([1, 2, 3, 4, 5]).toContain(new Date(chip.dataset.start).getDay());
        });
    });

    it('uses a suggestion even when the click lands on its icon', async () => {
        const chip = query('.suggestion-chip');
        chip.querySelector('lightning-icon').dispatchEvent(new CustomEvent('click', { bubbles: true }));
        await flushPromises();

        const startInput = queryAll('lightning-input').find((input) => input.type === 'datetime');
        expect(startInput.value).toBe(chip.dataset.start);
    });

    it('shows the real conflicts returned by Apex', async () => {
        const start = new Date(2026, 0, 9, 10, 0);
        const end = new Date(2026, 0, 9, 11, 0);
        getConflicts.mockResolvedValue([
            { id: '00U1', subject: 'Dentist', startTime: start.toISOString(), endTime: end.toISOString() }
        ]);
        await setTimes(start, end);
        await click('Check Availability');

        expect(getConflicts).toHaveBeenCalledWith({ startTime: start.toISOString(), endTime: end.toISOString() });
        expect(query('.conflict-subject').textContent).toBe('Dentist');
        expect(messages()).toEqual(['You already have something booked at this time']);
    });

    it('says when the time is free', async () => {
        await setTimes(new Date(2026, 0, 9, 10, 0), new Date(2026, 0, 9, 11, 0));
        await click('Check Availability');

        expect(query('.conflict-section')).toBeNull();
        expect(messages()).toEqual(['You are free at this time']);
    });

    it('reports a failed check instead of claiming the time is free', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => {});
        getConflicts.mockRejectedValue(new Error('offline'));
        await setTimes(new Date(2026, 0, 9, 10, 0), new Date(2026, 0, 9, 11, 0));
        await click('Check Availability');

        expect(messages()).toEqual(['Could not check your calendar. Please try again.']);
    });

    it.each([
        ['a weekend', [2026, 0, 10, 10, 0], [2026, 0, 10, 11, 0], 'Interviews cannot be scheduled on a weekend'],
        ['a 6:30 PM finish', [2026, 0, 9, 17, 30], [2026, 0, 9, 18, 30], 'Interviews must be between 8:00 AM and 6:00 PM on the same day'],
        ['ten minutes', [2026, 0, 9, 10, 0], [2026, 0, 9, 10, 10], 'Interviews must be at least 15 minutes long']
    ])('does not save %s', async (_, start, end, message) => {
        await setTimes(new Date(...start), new Date(...end));
        await click('Schedule Interview');

        expect(createRecord).not.toHaveBeenCalled();
        expect(messages()).toEqual([message]);
    });

    it('saves the interview with times that include a time zone', async () => {
        const start = new Date(2026, 0, 9, 17, 0);
        const end = new Date(2026, 0, 9, 18, 0);
        await setTimes(start, end);
        await click('Schedule Interview');

        const { fields } = createRecord.mock.calls[0][0];
        expect(fields.StartDateTime).toBe(start.toISOString());
        expect(fields.EndDateTime).toBe(end.toISOString());
        expect(fields.WhatId).toBe('a00000000000001');
        expect(query('.success-banner')).not.toBeNull();
    });

    it('lists upcoming interviews', async () => {
        getUpcomingInterviews.emit([{
            id: '00U2', subject: 'Panel', startTime: new Date(2026, 0, 9, 10, 0).toISOString(),
            endTime: new Date(2026, 0, 9, 11, 0).toISOString(), location: 'Zoom'
        }]);
        await flushPromises();

        expect(query('.event-subject').textContent).toBe('Panel');
        expect(query('.calendar-tab.active .tab-badge').textContent).toBe('1');
    });
});
