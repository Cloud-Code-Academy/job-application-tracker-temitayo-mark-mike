import { createElement } from 'lwc';
import JobTrackerHomePage from 'c/jobTrackerHomePage';
import { refreshApex } from '@salesforce/apex';
import getApplicationAnalytics from '@salesforce/apex/ApplicationAnalyticsService.getApplicationAnalytics';
import getFollowUps from '@salesforce/apex/ApplicationAnalyticsService.getFollowUps';
import getUpcomingInterviews from '@salesforce/apex/InterviewCalendarService.getUpcomingInterviews';

jest.mock('@salesforce/apex/ApplicationAnalyticsService.getApplicationAnalytics', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
jest.mock('@salesforce/apex/ApplicationAnalyticsService.getFollowUps', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
jest.mock('@salesforce/apex/InterviewCalendarService.getUpcomingInterviews', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
jest.mock('@salesforce/apex', () => ({ refreshApex: jest.fn() }), { virtual: true });

const ANALYTICS = {
    totalApplications: 3,
    activeApplications: 2,
    interviewRate: 33.333333,
    successRate: 0,
    averageSalary: 100000,
    maxSalary: 120000,
    statusBreakdown: [
        { label: 'Applied', count: 2 },
        { label: 'Interviewing', count: 1 }
    ],
    recentActivity: [
        { id: 'a01', title: 'Acme', subtitle: 'Developer', status: 'Applied', lastModified: new Date().toISOString() }
    ]
};
const isoDay = (offset) => {
    const date = new Date();
    date.setDate(date.getDate() + offset);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};
const flush = () => new Promise((resolve) => process.nextTick(resolve));

describe('c-job-tracker-home-page', () => {
    let element;
    beforeEach(() => {
        element = createElement('c-job-tracker-home-page', { is: JobTrackerHomePage });
        document.body.appendChild(element);
    });
    afterEach(() => {
        document.body.removeChild(element);
        jest.clearAllMocks();
    });

    it('rounds rates for display', async () => {
        getApplicationAnalytics.emit(ANALYTICS);
        await flush();
        const values = [...element.shadowRoot.querySelectorAll('.stat-value')].map((node) => node.textContent);
        expect(values).toEqual(['3', '2', '33.3%', '0%']);
    });

    it('lists overdue follow-ups before upcoming interviews', async () => {
        getApplicationAnalytics.emit(ANALYTICS);
        getFollowUps.emit([
            { Id: 'a02', Company_Name__c: 'Globex', Position_Title__c: 'Architect', Follow_Up_Date__c: isoDay(-2) }
        ]);
        const tomorrow = new Date(Date.now() + 86400000).toISOString();
        getUpcomingInterviews.emit([{ id: '00U1', subject: 'Phone Screen', startTime: tomorrow, endTime: tomorrow }]);
        await flush();
        const rows = [...element.shadowRoot.querySelector('.rows').querySelectorAll('.row')];
        expect(rows.map((row) => row.dataset.id)).toEqual(['a02', '00U1']);
        expect(rows[0].querySelector('.is-late').textContent).toBe('2 days late');
        expect(element.shadowRoot.querySelector('.hero-summary').textContent).toBe(
            'Your next interview is tomorrow. 1 follow-up is due.'
        );
    });

    it('invites the user to start when there is no data', async () => {
        getApplicationAnalytics.emit({ totalApplications: 0 });
        await flush();
        expect(element.shadowRoot.querySelector('.empty-title').textContent).toBe('No applications yet');
    });

    it('stops loading after a retry', async () => {
        refreshApex.mockResolvedValue();
        getApplicationAnalytics.error({ message: 'Nope' });
        await flush();
        const panel = element.shadowRoot.querySelector('c-error-panel');
        expect(panel.errorDetails).toBe('Nope');
        panel.dispatchEvent(new CustomEvent('retry'));
        await flush();
        await flush();
        expect(refreshApex).toHaveBeenCalledTimes(1);
        expect(element.shadowRoot.querySelector('lightning-spinner')).toBeNull();
    });
});
