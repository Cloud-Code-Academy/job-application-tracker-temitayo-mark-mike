import { createElement } from 'lwc';
import CalendarIntegration from 'c/calendarIntegration';
import { createRecord } from 'lightning/uiRecordApi';
import getOpenApplications from '@salesforce/apex/InterviewCalendarService.getOpenApplications';
import findConflicts from '@salesforce/apex/InterviewCalendarService.findConflicts';

jest.mock('@salesforce/apex/InterviewCalendarService.getOpenApplications', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
jest.mock('@salesforce/apex/InterviewCalendarService.findConflicts', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex', () => ({ refreshApex: jest.fn(() => Promise.resolve()) }), { virtual: true });

const flush = async () => {
    for (let i = 0; i < 8; i++) {
        // eslint-disable-next-line no-await-in-loop
        await Promise.resolve();
    }
};

describe('c-calendar-integration', () => {
    let element;
    const field = (name) =>
        [...element.shadowRoot.querySelectorAll('lightning-input, lightning-combobox')].find((item) => item.name === name);
    const press = async (label) => {
        [...element.shadowRoot.querySelectorAll('lightning-button')].find((button) => button.label === label).click();
        await flush();
    };
    const pickFirstSlot = async () => {
        element.shadowRoot.querySelector('.chip').click();
        await flush();
    };
    const chooseApplication = async () => {
        getOpenApplications.emit([{ Id: 'a01', Company_Name__c: 'Acme', Position_Title__c: 'Developer' }]);
        await flush();
        field('applicationId').dispatchEvent(new CustomEvent('change', { detail: { value: 'a01' } }));
        await flush();
    };
    const notices = () => [...element.shadowRoot.querySelectorAll('.notice')].map((node) => node.textContent);

    beforeEach(() => {
        element = createElement('c-calendar-integration', { is: CalendarIntegration });
        document.body.appendChild(element);
    });
    afterEach(() => {
        document.body.removeChild(element);
        jest.clearAllMocks();
    });

    it('fills in a one hour slot at the local time shown', async () => {
        await pickFirstSlot();
        const start = new Date(field('startDateTime').value);
        const end = new Date(field('endDateTime').value);
        expect(field('startDateTime').value).toMatch(/Z$/);
        expect(start.getHours()).toBe(10);
        expect(end - start).toBe(3600000);
    });

    it('shows real conflicts and does not schedule over them', async () => {
        findConflicts.mockResolvedValue([
            { id: '00U1', subject: 'Dentist', startTime: '2026-01-05T18:00:00.000Z', endTime: '2026-01-05T19:00:00.000Z' }
        ]);
        await chooseApplication();
        await pickFirstSlot();
        await press('Schedule interview');
        expect(findConflicts).toHaveBeenCalledWith({
            startTime: field('startDateTime').value,
            endTime: field('endDateTime').value
        });
        expect(notices()[0]).toContain('Dentist');
        expect(createRecord).not.toHaveBeenCalled();
    });

    it('creates an event linked to the chosen application', async () => {
        findConflicts.mockResolvedValue([]);
        createRecord.mockResolvedValue({ id: '00U2' });
        await chooseApplication();
        await pickFirstSlot();
        await press('Schedule interview');
        const { apiName, fields } = createRecord.mock.calls[0][0];
        expect(apiName).toBe('Event');
        expect(fields).toMatchObject({ WhatId: 'a01', Subject: 'Interview - Developer at Acme' });
        expect(fields.StartDateTime).toMatch(/Z$/);
    });

    it('explains what is missing', async () => {
        await press('Schedule interview');
        expect(notices()).toEqual([
            'Choose the job application this interview is for.',
            'Enter a subject.',
            'Choose a start and end time.'
        ]);
    });

    it('blocks times the server would reject', async () => {
        const saturday = new Date();
        saturday.setDate(saturday.getDate() + ((13 - saturday.getDay()) % 7) + 1);
        saturday.setHours(7, 0, 0, 0);
        field('startDateTime').dispatchEvent(new CustomEvent('change', { detail: { value: saturday.toISOString() } }));
        await flush();
        await press('Check availability');
        expect(notices()).toEqual([
            'Interviews can only be scheduled Monday to Friday.',
            'Interviews must be between 8 AM and 6 PM.'
        ]);
        expect(findConflicts).not.toHaveBeenCalled();
    });
});
