import { createElement } from 'lwc';
import JobApplicationDashboard from 'c/jobApplicationDashboard';
import { mockNavigate } from 'lightning/navigation';
import { refreshApex } from '@salesforce/apex';
import getJobApplicationStats from '@salesforce/apex/ApplicationAnalyticsService.getJobApplicationStats';
import getRecentApplications from '@salesforce/apex/ApplicationAnalyticsService.getRecentApplications';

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

jest.mock(
    'lightning/navigation',
    () => {
        const Navigate = Symbol('Navigate');
        const navigate = jest.fn();
        const NavigationMixin = (Base) => class extends Base {
            [Navigate](pageReference) {
                navigate(pageReference);
            }
        };
        NavigationMixin.Navigate = Navigate;
        return { NavigationMixin, mockNavigate: navigate };
    },
    { virtual: true }
);

const flushPromises = () => new Promise((resolve) => { process.nextTick(resolve); });

const STATS = {
    totalApplications: 20,
    averageSalary: 95000,
    interviewRate: 35,
    successRate: 5,
    minSalary: 70000,
    maxSalary: 130000,
    statusBreakdown: { Applied: 15, Interviewing: 5 },
    topCompanies: [{ name: 'Acme', count: 3 }]
};
const RECENT = [{
    Id: 'a00000000000001', Name: 'JA-0001', Company_Name__c: 'Acme', Position_Title__c: 'Developer',
    Status__c: 'Applied', Salary__c: 100000, Application_Date__c: '2026-01-15'
}];

describe('c-job-application-dashboard', () => {
    let element;

    beforeEach(() => {
        element = createElement('c-job-application-dashboard', { is: JobApplicationDashboard });
        document.body.appendChild(element);
    });

    afterEach(() => {
        document.body.removeChild(element);
        jest.clearAllMocks();
    });

    const query = (selector) => element.shadowRoot.querySelector(selector);
    const button = (label) => [...element.shadowRoot.querySelectorAll('lightning-button')].find((b) => b.label === label);
    const loadData = async () => {
        getJobApplicationStats.emit(STATS);
        getRecentApplications.emit(RECENT);
        await flushPromises();
    };

    it('shows only the spinner while loading', () => {
        expect(query('lightning-spinner')).not.toBeNull();
        expect(query('.no-data-container')).toBeNull();
    });

    it('shows the metrics', async () => {
        await loadData();
        expect([...element.shadowRoot.querySelectorAll('.metric-value')].map((node) => node.textContent))
            .toEqual(['20', '$95,000', '5%', '35%']);
        expect(query('lightning-spinner')).toBeNull();
    });

    it('shows the application date that was entered, in any time zone', async () => {
        await loadData();
        expect(query('.application-date').textContent).toBe('Jan 15, 2026');
    });

    it('draws status bars in the detailed view', async () => {
        await loadData();
        button('Detailed View').click();
        await flushPromises();
        expect(query('.status-progress').style.width).toBe('75%');
        expect(button('Simple View')).toBeDefined();
    });

    it('opens an application', async () => {
        await loadData();
        query('.recent-application-item').click();
        expect(mockNavigate.mock.calls[0][0].attributes).toMatchObject({
            recordId: 'a00000000000001', actionName: 'view'
        });
    });

    it('opens the list of all applications', async () => {
        await loadData();
        button('View All Applications').click();
        expect(mockNavigate.mock.calls[0][0]).toMatchObject({
            type: 'standard__objectPage', state: { filterName: 'All_Job_Applications' }
        });
    });

    it('refreshes both wired results', async () => {
        await loadData();
        button('Refresh').click();
        await flushPromises();
        expect(refreshApex).toHaveBeenCalledTimes(2);
        expect(refreshApex.mock.calls.map(([wired]) => wired.data)).toEqual([STATS, RECENT]);
    });

    it('shows an error without also saying there is no data', async () => {
        getJobApplicationStats.error();
        await flushPromises();
        expect(query('.slds-alert_error')).not.toBeNull();
        expect(query('.no-data-container')).toBeNull();
    });

    it('says when there are no applications', async () => {
        getJobApplicationStats.emit({ totalApplications: 0 });
        await flushPromises();
        expect(query('.no-data-container').textContent).toContain('last 30 days');
    });
});
