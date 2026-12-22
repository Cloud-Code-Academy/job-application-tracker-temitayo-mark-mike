import { createElement } from 'lwc';
import JobApplicationDashboard from 'c/jobApplicationDashboard';
import getJobApplicationStats from '@salesforce/apex/ApplicationAnalyticsService.getJobApplicationStats';
import getRecentApplications from '@salesforce/apex/ApplicationAnalyticsService.getRecentApplications';
import { refreshApex } from '@salesforce/apex';
import { navigateMock } from 'lightning/navigation';

jest.mock(
    '@salesforce/apex/ApplicationAnalyticsService.getJobApplicationStats',
    () => {
        const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
        return { default: createApexTestWireAdapter(jest.fn()) };
    },
    { virtual: true }
);
jest.mock(
    '@salesforce/apex/ApplicationAnalyticsService.getRecentApplications',
    () => {
        const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
        return { default: createApexTestWireAdapter(jest.fn()) };
    },
    { virtual: true }
);
jest.mock('@salesforce/apex', () => ({ refreshApex: jest.fn(() => Promise.resolve()) }), { virtual: true });

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const text = (element, selector) => element.shadowRoot.querySelector(selector)?.textContent;

afterEach(() => {
    while (document.body.firstChild) document.body.removeChild(document.body.firstChild);
    jest.clearAllMocks();
});

const STATS = {
    totalApplications: 4, averageSalary: 95000, minSalary: 80000, maxSalary: 110000,
    responsesReceived: 1, interviewsScheduled: 1,
    statusBreakdown: { Applied: 3, Interviewing: 1 }, topCompanies: [{ name: 'Acme', count: 2 }]
};

async function create(stats = STATS) {
    const element = createElement('c-job-application-dashboard', { is: JobApplicationDashboard });
    document.body.appendChild(element);
    if (stats) getJobApplicationStats.emit(stats);
    getRecentApplications.emit([
        { Id: 'a1', Company_Name__c: 'Acme', Position_Title__c: 'Developer', Status__c: 'Applied', Application_Date__c: '2025-01-15' }
    ]);
    await flush();
    return element;
}
const button = (element, label) =>
    [...element.shadowRoot.querySelectorAll('lightning-button')].find((b) => b.label === label);

describe('c-job-application-dashboard', () => {
    it('does not claim there is no data while loading', async () => {
        const element = await create(null);
        expect(element.shadowRoot.querySelector('lightning-spinner')).not.toBeNull();
        expect(element.shadowRoot.querySelector('.no-data-container')).toBeNull();
    });

    it('shows metrics and recent applications', async () => {
        const element = await create();
        expect(text(element, '.total-applications .metric-value')).toBe('4');
        expect(text(element, '.interview-rate .metric-value')).toBe('25%');
        expect(text(element, '.application-date')).toBe('Jan 15, 2025');
    });

    it('toggles the detailed view', async () => {
        const element = await create();
        button(element, 'Detailed View').click();
        await flush();
        expect(button(element, 'Simple View')).toBeDefined();
        expect(element.shadowRoot.querySelector('.status-progress').getAttribute('style')).toContain('75%');
    });

    it('refreshes both wires', async () => {
        const element = await create();
        button(element, 'Refresh').click();
        await flush();
        expect(refreshApex.mock.calls.map(([wired]) => !!wired.data)).toEqual([true, true]);
    });

    it('opens an application', async () => {
        const element = await create();
        element.shadowRoot.querySelector('.recent-application-item').click();
        expect(navigateMock.mock.calls[0][0].attributes.recordId).toBe('a1');
    });

    it('explains an empty result', async () => {
        const element = await create({ ...STATS, totalApplications: 0 });
        expect(element.shadowRoot.querySelector('.no-data-container')).not.toBeNull();
    });
});
