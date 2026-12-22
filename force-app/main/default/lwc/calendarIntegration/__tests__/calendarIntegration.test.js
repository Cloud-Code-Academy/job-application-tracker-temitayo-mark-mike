import { createElement } from 'lwc';
import CalendarIntegration from 'c/calendarIntegration';
import { createRecord } from 'lightning/uiRecordApi';
import getUpcomingInterviews from '@salesforce/apex/InterviewCalendarService.getUpcomingInterviews';
import getConflicts from '@salesforce/apex/InterviewCalendarService.getConflicts';
import getOpenApplications from '@salesforce/apex/ApplicationAnalyticsService.getOpenApplications';

jest.mock('@salesforce/apex/InterviewCalendarService.getUpcomingInterviews', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
jest.mock('@salesforce/apex/InterviewCalendarService.getPastInterviews', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
jest.mock('@salesforce/apex/ApplicationAnalyticsService.getOpenApplications', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
jest.mock('@salesforce/apex/InterviewCalendarService.getConflicts', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('lightning/uiRecordApi', () => {
    const { createLdsTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return {
        getRecord: createLdsTestWireAdapter(jest.fn()),
        updateRecord: jest.fn(() => Promise.resolve()),
        createRecord: jest.fn(() => Promise.resolve({ id: '1' }))
    };
});
jest.mock('@salesforce/apex', () => ({ refreshApex: jest.fn(() => Promise.resolve()) }), { virtual: true });
const flush = () => new Promise((resolve) => setImmediate(resolve));
const query = (element, selector) => element.shadowRoot.querySelector(selector);
const queryAll = (element, selector) => [...element.shadowRoot.querySelectorAll(selector)];

describe('c-calendar-integration', () => {
    beforeEach(() => {
        getConflicts.mockResolvedValue([]);
    });

    afterEach(() => {
        while (document.body.firstChild) {
            document.body.removeChild(document.body.firstChild);
        }
        jest.clearAllMocks();
    });

    async function render() {
        const element = createElement('c-calendar-integration', { is: CalendarIntegration });
        document.body.appendChild(element);
        getUpcomingInterviews.emit([]);
        getOpenApplications.emit([{ Id: 'a01', Company_Name__c: 'Acme', Position_Title__c: 'Developer' }]);
        await flush();
        return element;
    }

    const change = async (element, name, value) => {
        queryAll(element, 'lightning-input, lightning-combobox')
            .find((field) => field.name === name)
            .dispatchEvent(new CustomEvent('change', { detail: { value } }));
        await flush();
    };
    const press = async (element, label) => {
        queryAll(element, 'lightning-button')
            .find((button) => button.label === label)
            .click();
        await flush();
    };
    const messages = (element) => query(element, '.messages').textContent;
    const nextWeekday = (weekday, hour) => {
        const date = new Date();
        do {
            date.setDate(date.getDate() + 1);
        } while (date.getDay() !== weekday);
        date.setHours(hour, 0, 0, 0);
        return date.toISOString();
    };

    it('schedules an interview against the chosen application', async () => {
        const element = await render();
        await change(element, 'application', 'a01');
        const slot = query(element, '[data-start]');
        const { start, end } = slot.dataset;
        slot.click();
        await press(element, 'Schedule interview');

        expect(getConflicts).toHaveBeenCalledWith({ startTime: start, endTime: end });
        expect(createRecord.mock.calls[0][0]).toMatchObject({
            apiName: 'Event',
            fields: { Subject: 'Interview: Developer at Acme', StartDateTime: start, EndDateTime: end, WhatId: 'a01' }
        });
        expect(messages(element)).toBe('Interview scheduled.');
    });

    it('reports real conflicts and does not book over them', async () => {
        getConflicts.mockResolvedValue([
            { id: 'e1', subject: 'Dentist', startTime: nextWeekday(1, 10), endTime: nextWeekday(1, 11) }
        ]);
        const element = await render();
        await change(element, 'subject', 'Interview');
        await change(element, 'start', nextWeekday(1, 10));
        await press(element, 'Schedule interview');
        expect(messages(element)).toContain('Overlaps with "Dentist"');
        expect(createRecord).not.toHaveBeenCalled();
    });

    it('says when a time is free', async () => {
        const element = await render();
        await change(element, 'start', nextWeekday(1, 10));
        await press(element, 'Check availability');
        expect(messages(element)).toBe("You're free at that time.");
    });

    it('catches weekends and late times before saving', async () => {
        const element = await render();
        await change(element, 'subject', 'Interview');
        await change(element, 'start', nextWeekday(6, 20));
        await press(element, 'Schedule interview');
        expect(messages(element)).toContain('Choose a weekday');
        expect(messages(element)).toContain('between 8:00 AM and 6:00 PM');
        expect(getConflicts).not.toHaveBeenCalled();
    });

    it('only suggests weekday slots that are free', async () => {
        const element = await render();
        const first = query(element, '[data-start]').dataset;
        const booked = first.start;
        getUpcomingInterviews.emit([{ id: 'e1', subject: 'Busy', startTime: first.start, endTime: first.end }]);
        await flush();
        const slots = queryAll(element, '[data-start]').map((slot) => slot.dataset.start);
        expect(slots).toHaveLength(6);
        expect(slots).not.toContain(booked);
        expect(slots.every((slot) => ![0, 6].includes(new Date(slot).getDay()))).toBe(true);
    });

    it('shows the server message when saving fails', async () => {
        createRecord.mockRejectedValueOnce({ body: { message: 'Time conflict detected' } });
        const element = await render();
        await change(element, 'subject', 'Interview');
        query(element, '[data-start]').click();
        await press(element, 'Schedule interview');
        expect(messages(element)).toBe('Time conflict detected');
    });
});
