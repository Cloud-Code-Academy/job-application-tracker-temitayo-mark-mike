import { createElement } from 'lwc';
import CalendarIntegration from 'c/calendarIntegration';
import getUpcomingInterviews from '@salesforce/apex/InterviewCalendarService.getUpcomingInterviews';
import getOpenApplications from '@salesforce/apex/InterviewCalendarService.getOpenApplications';
import getConflicts from '@salesforce/apex/InterviewCalendarService.getConflicts';
import { createRecord } from 'lightning/uiRecordApi';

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
jest.mock(
    '@salesforce/apex/InterviewCalendarService.getOpenApplications',
    () => {
        const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
        return { default: createApexTestWireAdapter(jest.fn()) };
    },
    { virtual: true }
);
jest.mock('@salesforce/apex/InterviewCalendarService.getConflicts', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex', () => ({ refreshApex: jest.fn(() => Promise.resolve()) }), { virtual: true });

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const text = (element, selector) => element.shadowRoot.querySelector(selector)?.textContent;

afterEach(() => {
    while (document.body.firstChild) document.body.removeChild(document.body.firstChild);
    jest.clearAllMocks();
});

const APPS = [{ Id: 'a1', Company_Name__c: 'Acme', Position_Title__c: 'Developer', Status__c: 'Applied' }];

async function create() {
    const element = createElement('c-calendar-integration', { is: CalendarIntegration });
    document.body.appendChild(element);
    getOpenApplications.emit(APPS);
    await flush();
    return element;
}
async function pickApplicationAndSlot(element) {
    element.shadowRoot.querySelector('lightning-combobox')
        .dispatchEvent(new CustomEvent('change', { detail: { value: 'a1' } }));
    // Click the text inside the chip, as a user would
    element.shadowRoot.querySelector('.suggestion-chip span').click();
    await flush();
}
const press = async (element, label) => {
    [...element.shadowRoot.querySelectorAll('lightning-button')].find((b) => b.label === label).click();
    await flush();
};

describe('c-calendar-integration', () => {
    it('suggests eight weekday slots', async () => {
        const element = await create();
        const chips = [...element.shadowRoot.querySelectorAll('.suggestion-chip')];
        expect(chips).toHaveLength(8);
        chips.forEach((chip) => expect([0, 6]).not.toContain(new Date(chip.dataset.start).getDay()));
    });

    it('reports real conflicts from the calendar and does not save', async () => {
        getConflicts.mockResolvedValue([
            { id: 'e1', subject: 'Dentist', startTime: '2030-01-07T15:00:00.000Z', endTime: '2030-01-07T16:00:00.000Z' }
        ]);
        const element = await create();
        await pickApplicationAndSlot(element);
        await press(element, 'Schedule Interview');
        expect(text(element, '.conflict-subject')).toBe('Dentist');
        expect(createRecord).not.toHaveBeenCalled();
    });

    it('checks availability without saving', async () => {
        getConflicts.mockResolvedValue([]);
        const element = await create();
        await pickApplicationAndSlot(element);
        await press(element, 'Check Availability');
        expect(text(element, '.message-success')).toContain('No scheduling conflicts');
        const { startTime, endTime } = getConflicts.mock.calls[0][0];
        expect(new Date(endTime) - new Date(startTime)).toBe(3600000);
        expect(startTime).toMatch(/Z$/);
        expect(createRecord).not.toHaveBeenCalled();
    });

    it('links the interview to the chosen application', async () => {
        getConflicts.mockResolvedValue([]);
        createRecord.mockResolvedValue({ id: 'e1' });
        const element = await create();
        await pickApplicationAndSlot(element);
        await press(element, 'Schedule Interview');
        const { fields } = createRecord.mock.calls[0][0];
        expect(Object.values(fields)).toEqual(expect.arrayContaining(['a1', 'Interview - Developer at Acme']));
        expect(element.shadowRoot.querySelector('.success-banner')).not.toBeNull();
    });

    it('rejects a weekend before calling the server', async () => {
        const element = await create();
        const saturday = new Date();
        saturday.setDate(saturday.getDate() + ((6 - saturday.getDay() + 7) % 7 || 7));
        saturday.setHours(10, 0, 0, 0);
        const inputs = element.shadowRoot.querySelectorAll('lightning-input');
        inputs[0].value = 'Interview';
        inputs[0].dispatchEvent(new CustomEvent('change'));
        inputs[1].value = saturday.toISOString();
        inputs[1].dispatchEvent(new CustomEvent('change'));
        await press(element, 'Schedule Interview');
        expect(text(element, '.message-error')).toContain('weekend');
        expect(getConflicts).not.toHaveBeenCalled();
    });

    it('lists upcoming interviews', async () => {
        const element = await create();
        const start = new Date(Date.now() + 50 * 3600000);
        getUpcomingInterviews.emit([{
            id: 'e1', subject: 'Panel', startTime: start.toISOString(),
            endTime: new Date(start.getTime() + 3600000).toISOString(), relatedRecordName: 'JA-1', relatedRecordId: 'a1'
        }]);
        await flush();
        expect(text(element, '.event-subject')).toBe('Panel');
        expect(text(element, '.event-link')).toContain('JA-1');
    });
});
