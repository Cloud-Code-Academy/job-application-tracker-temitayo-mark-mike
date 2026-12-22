import { createElement } from 'lwc';
import JobTrackerHomePage from 'c/jobTrackerHomePage';
import { updateRecord } from 'lightning/uiRecordApi';
import getApplicationAnalytics from '@salesforce/apex/ApplicationAnalyticsService.getApplicationAnalytics';
import getUpcomingFollowUps from '@salesforce/apex/ApplicationAnalyticsService.getUpcomingFollowUps';
import getUpcomingInterviews from '@salesforce/apex/InterviewCalendarService.getUpcomingInterviews';
import { toDayValue } from 'c/trackerUtils';

jest.mock('@salesforce/apex/ApplicationAnalyticsService.getApplicationAnalytics', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
jest.mock('@salesforce/apex/ApplicationAnalyticsService.getUpcomingFollowUps', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
jest.mock('@salesforce/apex/InterviewCalendarService.getUpcomingInterviews', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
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
const text = (element) => element.shadowRoot.textContent;

const ANALYTICS = {
    totalApplications: 4,
    activeApplications: 3,
    submittedApplications: 2,
    interviewRate: 50,
    successRate: 0,
    averageSalary: 120000,
    maxSalary: 150000,
    statusBreakdown: [
        { label: 'Applying', count: 2 },
        { label: 'Interviewing', count: 1 },
        { label: 'Closed', count: 1 }
    ],
    recentActivity: [
        { id: 'a01', title: 'Acme', subtitle: 'Developer', status: 'Applying', lastModified: new Date().toISOString() }
    ]
};
const fromToday = (days) => {
    const date = new Date();
    date.setDate(date.getDate() + days);
    return date;
};

describe('c-job-tracker-home-page', () => {

    afterEach(() => {
        while (document.body.firstChild) {
            document.body.removeChild(document.body.firstChild);
        }
        jest.clearAllMocks();
    });

    async function render(analytics = ANALYTICS) {
        const element = createElement('c-job-tracker-home-page', { is: JobTrackerHomePage });
        document.body.appendChild(element);
        getApplicationAnalytics.emit(analytics);
        getUpcomingFollowUps.emit([
            {
                Id: 'a02',
                Company_Name__c: 'Globex',
                Position_Title__c: 'Analyst',
                Status__c: 'Applied',
                Follow_Up_Date__c: toDayValue(fromToday(-2))
            }
        ]);
        getUpcomingInterviews.emit([]);
        await flush();
        return element;
    }

    it('shows rates against submitted applications', async () => {
        const element = await render();
        const stats = queryAll(element, '.stat').map((stat) => stat.textContent);
        expect(stats[0]).toContain('3');
        expect(stats[1]).toContain('50%');
        expect(stats[1]).toContain('of 2 submitted');
    });

    it('gives every status a badge', async () => {
        const element = await render();
        expect(query(element, '.badge-applying').textContent).toBe('Applying');
    });

    it('highlights overdue follow-ups', async () => {
        const element = await render();
        expect(query(element, '.badge-overdue').textContent).toBe('2 days overdue');
        expect(query(element, '.page-subtitle').textContent).toBe('1 overdue follow-up');
    });

    it('moves a snoozed follow-up to a week from today', async () => {
        const element = await render();
        query(element, '[data-action="snooze"]').click();
        await flush();
        expect(updateRecord).toHaveBeenCalledWith({
            fields: { Id: 'a02', Follow_Up_Date__c: toDayValue(fromToday(7)) }
        });
    });

    it('clears a finished follow-up and reports a failed save', async () => {
        const element = await render();
        const onToast = jest.fn();
        element.addEventListener('lightning__showtoast', onToast);
        updateRecord.mockRejectedValueOnce({ body: { message: 'No access' } });

        query(element, '[data-action="done"]').click();
        await flush();
        expect(updateRecord).toHaveBeenCalledWith({ fields: { Id: 'a02', Follow_Up_Date__c: null } });
        expect(onToast.mock.calls[0][0].detail).toMatchObject({ variant: 'error', message: 'No access' });
    });

    it('invites a new user to add an application', async () => {
        const element = await render({ totalApplications: 0 });
        expect(text(element)).toContain('Add your first application');
        expect(query(element, '.stats')).toBeNull();
    });

    it('offers a retry when loading fails', async () => {
        const element = createElement('c-job-tracker-home-page', { is: JobTrackerHomePage });
        document.body.appendChild(element);
        getApplicationAnalytics.error({ message: 'Server error' });
        await flush();
        expect(query(element, 'c-error-panel').showRetry).toBe(true);
    });
});
