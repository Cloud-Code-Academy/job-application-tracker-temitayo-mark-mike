import { createElement } from 'lwc';
import JobTrackerHomePage from 'c/jobTrackerHomePage';
import { updateRecord } from 'lightning/uiRecordApi';
import { refreshApex } from '@salesforce/apex';
import getApplicationAnalytics from '@salesforce/apex/ApplicationAnalyticsService.getApplicationAnalytics';
import getFollowUps from '@salesforce/apex/ApplicationAnalyticsService.getFollowUps';
import getUpcomingInterviews from '@salesforce/apex/InterviewCalendarService.getUpcomingInterviews';

jest.mock(
    '@salesforce/apex/ApplicationAnalyticsService.getApplicationAnalytics',
    () => {
        const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
        return { default: createApexTestWireAdapter(jest.fn()) };
    },
    { virtual: true }
);
jest.mock(
    '@salesforce/apex/ApplicationAnalyticsService.getFollowUps',
    () => {
        const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
        return { default: createApexTestWireAdapter(jest.fn()) };
    },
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
jest.mock('@salesforce/apex', () => ({ refreshApex: jest.fn(() => Promise.resolve()) }), { virtual: true });

const DATA = {
    totalApplications: 3,
    activeApplications: 2,
    submittedApplications: 3,
    interviewRate: 33.3333333333,
    successRate: 0,
    averageSalary: 0,
    minSalary: 0,
    maxSalary: 0,
    statusBreakdown: [
        { label: 'Applied', count: 1 },
        { label: 'Interviewing', count: 1 },
        { label: 'Closed', count: 1 }
    ],
    recentActivity: [
        { id: 'a1', title: 'Acme', subtitle: 'Developer', status: 'Applied', lastModified: new Date().toISOString() }
    ]
};

const flush = () => new Promise((resolve) => setTimeout(resolve));
const DAY_MS = 86400000;

function create() {
    const element = createElement('c-job-tracker-home-page', { is: JobTrackerHomePage });
    document.body.appendChild(element);
    return element;
}

describe('c-job-tracker-home-page', () => {
    afterEach(() => {
        document.body.replaceChildren();
        jest.clearAllMocks();
    });

    it('shows a spinner until data arrives, then rounded numbers', async () => {
        const element = create();
        expect(element.shadowRoot.querySelector('lightning-spinner')).not.toBeNull();
        getApplicationAnalytics.emit(DATA);
        await flush();
        expect(element.shadowRoot.querySelector('lightning-spinner')).toBeNull();
        const stats = element.shadowRoot.querySelector('.stats').textContent;
        expect(stats).toContain('33.3%');
        expect(stats).toContain('1 of 3 submitted');
    });

    it('lists interviews before follow-ups and flags overdue ones', async () => {
        const element = create();
        getApplicationAnalytics.emit(DATA);
        getFollowUps.emit([
            { Id: 'a1', Company_Name__c: 'Acme', Position_Title__c: 'Developer', Follow_Up_Date__c: '2020-01-01' }
        ]);
        getUpcomingInterviews.emit([
            { id: 'e1', subject: 'Panel Interview', startTime: new Date(Date.now() + DAY_MS).toISOString() }
        ]);
        await flush();
        const rows = [...element.shadowRoot.querySelector('.rows').querySelectorAll('li')].map((row) => row.textContent);
        expect(rows[0]).toContain('Panel Interview');
        expect(rows[0]).toContain('Tomorrow');
        expect(rows[1]).toContain('Follow up with Acme');
        expect(rows[1]).toContain('Overdue');
    });

    it('snoozes and completes a follow-up', async () => {
        updateRecord.mockResolvedValue({});
        const element = create();
        getApplicationAnalytics.emit(DATA);
        getFollowUps.emit([
            { Id: 'a1', Company_Name__c: 'Acme', Position_Title__c: 'Developer', Follow_Up_Date__c: '2020-01-01' }
        ]);
        await flush();
        element.shadowRoot.querySelector('.snooze').click();
        await flush();
        const [{ fields }] = updateRecord.mock.calls[0];
        expect(fields.Id).toBe('a1');
        expect(fields.Follow_Up_Date__c).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(new Date(fields.Follow_Up_Date__c) > new Date()).toBe(true);
        element.shadowRoot.querySelector('.done').click();
        await flush();
        expect(updateRecord.mock.calls[1][0]).toEqual({ fields: { Id: 'a1', Follow_Up_Date__c: null } });
        expect(refreshApex).toHaveBeenCalledTimes(2);
    });

    it('explains why a follow-up could not be updated', async () => {
        updateRecord.mockRejectedValue({ body: { message: 'No edit access' } });
        const toast = jest.fn();
        const element = create();
        element.addEventListener('lightning__showtoast', toast);
        getApplicationAnalytics.emit(DATA);
        getFollowUps.emit([{ Id: 'a1', Company_Name__c: 'Acme', Follow_Up_Date__c: '2020-01-01' }]);
        await flush();
        element.shadowRoot.querySelector('.done').click();
        await flush();
        expect(toast.mock.calls[0][0].detail).toMatchObject({ variant: 'error', message: 'No edit access' });
        expect(element.shadowRoot.querySelector('.done').disabled).toBe(false);
    });

    it('refetches when Try Again is pressed', async () => {
        const element = create();
        getApplicationAnalytics.error({ message: 'Down' });
        await flush();
        element.shadowRoot.querySelector('c-error-panel').dispatchEvent(new CustomEvent('retry'));
        await flush();
        expect(refreshApex).toHaveBeenCalledTimes(1);
        expect(element.shadowRoot.querySelector('lightning-spinner')).toBeNull();
    });

    it('invites a new user to add an application', async () => {
        const element = create();
        getApplicationAnalytics.emit({ ...DATA, totalApplications: 0, statusBreakdown: [], recentActivity: [] });
        await flush();
        expect(element.shadowRoot.querySelector('.stats')).toBeNull();
        expect(element.shadowRoot.querySelector('lightning-button').label).toBe('Add your first application');
    });
});
