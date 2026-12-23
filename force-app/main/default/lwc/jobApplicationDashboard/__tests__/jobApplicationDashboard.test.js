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
jest.mock('lightning/navigation', () => {
    const Navigate = Symbol('Navigate');
    const navigate = jest.fn();
    const NavigationMixin = (Base) =>
        class extends Base {
            [Navigate](pageReference) {
                navigate(pageReference);
            }
        };
    NavigationMixin.Navigate = Navigate;
    return { NavigationMixin, mockNavigate: navigate };
});
jest.mock('@salesforce/apex', () => ({ refreshApex: jest.fn(() => Promise.resolve()) }), { virtual: true });

const STATS = {
    totalApplications: 4,
    activeApplications: 3,
    submittedApplications: 2,
    interviewsScheduled: 1,
    averageSalary: 100000,
    minSalary: 90000,
    maxSalary: 110000,
    statusBreakdown: { Closed: 1, Applied: 2, Interviewing: 1 },
    topCompanies: [{ name: 'Acme', count: 2 }]
};
const RECENT = [
    {
        Id: 'a1',
        Company_Name__c: 'Acme',
        Position_Title__c: 'Developer',
        Status__c: 'Applied',
        Application_Date__c: '2026-03-01'
    }
];

const flush = () => new Promise((resolve) => setTimeout(resolve));

async function create(stats = STATS) {
    const element = createElement('c-job-application-dashboard', { is: JobApplicationDashboard });
    document.body.appendChild(element);
    getJobApplicationStats.emit(stats);
    getRecentApplications.emit(RECENT);
    await flush();
    return element;
}

describe('c-job-application-dashboard', () => {
    afterEach(() => {
        document.body.replaceChildren();
        jest.clearAllMocks();
    });

    it('shows metrics and recent applications', async () => {
        const element = await create();
        expect(element.shadowRoot.querySelector('.stats').textContent).toContain('50%');
        expect(element.shadowRoot.querySelector('.row-detail').textContent).toBe('Developer · Applied Mar 1, 2026');
    });

    it('shows the breakdown in pipeline order on request', async () => {
        const element = await create();
        expect(element.shadowRoot.querySelector('.bars')).toBeNull();
        element.shadowRoot.querySelector('.details-toggle').click();
        await flush();
        const labels = [...element.shadowRoot.querySelectorAll('.bar-row')].map((row) => row.firstChild.textContent);
        expect(labels).toEqual(['Applied', 'Interviewing', 'Closed']);
    });

    it('requests a new timeframe', async () => {
        const element = await create();
        element.shadowRoot
            .querySelector('lightning-combobox')
            .dispatchEvent(new CustomEvent('change', { detail: { value: 'all' } }));
        await flush();
        expect(getJobApplicationStats.getLastConfig()).toEqual({ timeframeDays: 'all' });
        expect(element.shadowRoot.querySelector('lightning-spinner')).not.toBeNull();
    });

    it('opens a record and refreshes both data sources', async () => {
        const element = await create();
        element.shadowRoot.querySelector('.open-record').click();
        expect(mockNavigate.mock.calls[0][0].attributes.recordId).toBe('a1');
        element.shadowRoot.querySelector('lightning-button-icon').click();
        await flush();
        expect(refreshApex).toHaveBeenCalledTimes(2);
    });

    it('explains an empty timeframe and surfaces errors', async () => {
        const element = await create({ ...STATS, totalApplications: 0 });
        expect(element.shadowRoot.querySelector('.empty').textContent).toContain('last 30 days');
        getJobApplicationStats.error({ message: 'No access' });
        await flush();
        expect(element.shadowRoot.querySelector('c-error-panel').friendlyMessage).toBe('No access');
    });
});
